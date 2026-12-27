/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { db } from '../lib/firebase';
import { doc, getDoc, setDoc, updateDoc, onSnapshot, deleteField, Unsubscribe } from 'firebase/firestore';
import { BeaconSession, BeaconMember, BeaconMeetupPin, BeaconStatusPing } from '../types';
import { getCachedActiveTrailSession } from './trailSafetyService';

export const LOCAL_STORAGE_KEY_SESSION = 'camgo_party_active_session_code';
export const LOCAL_STORAGE_KEY_CACHED_SESSION = 'camgo_party_cached_session_data';
const LOCAL_STORAGE_KEY_EMERGENCY_CONTACT = 'camgo_party_emergency_contact_v1';
const PARTY_DB_NAME = 'camgo_party_beacon_db';
const PARTY_DB_VERSION = 2;

export interface PendingPartyPingRecord {
  id: string;
  sessionCode: string;
  memberId: string;
  statusPing: BeaconStatusPing;
  coords?: {
    latitude: number;
    longitude: number;
    accuracy: number;
    batteryLevel?: number | null;
    isCharging?: boolean | null;
  } | null;
  queuedAt: number;
}

class BeaconService {
  /**
   * Retrieves an existing session by code from Firestore
   */
  async getSession(rawCode: string): Promise<BeaconSession | null> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return null;

    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      const snap = await getDoc(sessionRef);
      if (snap.exists()) {
        const data = snap.data() as BeaconSession;
        this.cacheLocalSession(data);
        return data;
      }
      return null;
    } catch (err) {
      console.warn(`[BeaconService] Error fetching session ${code}:`, err);
      return null;
    }
  }

  /**
   * Creates a brand new beacon session with the creating user as the first designated member.
   * No mock users are added.
   */
  async createSession(
    rawCode: string,
    creatorMember: BeaconMember,
    sessionName?: string,
    durationHours: number = 8
  ): Promise<BeaconSession> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    const sessionRef = doc(db, 'beacon_sessions', code);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + durationHours * 3600 * 1000).toISOString();

    const newSession: BeaconSession = {
      id: code,
      code,
      name: sessionName?.trim() || `Cameron Highlands Group (${code})`,
      createdBy: creatorMember.id,
      createdByName: creatorMember.name,
      createdAt: now.toISOString(),
      expiresAt,
      durationHours,
      status: 'active',
      members: {
        [creatorMember.id]: creatorMember,
      },
    };

    try {
      await setDoc(sessionRef, newSession);
    } catch (err) {
      console.warn('[BeaconService] Firestore setDoc note (offline/pending):', err);
    }

    this.cacheLocalSession(newSession);
    return newSession;
  }

  /**
   * Joins an existing beacon session. If the session exists, adds the user as a designated member.
   * If not found, throws a NOT_FOUND error so the UI can prompt the user to create it.
   */
  /**
   * Joins an existing beacon session. If the session exists, adds the user as a designated member.
   * If not found, throws a NOT_FOUND error so the UI can prompt the user to create it.
   */
  async joinSession(
    rawCode: string,
    member: BeaconMember
  ): Promise<BeaconSession> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    console.log('[BeaconService] Joining session:', code, 'Member:', member.id);
    const sessionRef = doc(db, 'beacon_sessions', code);

    const snap = await getDoc(sessionRef);
    if (!snap.exists()) {
      console.error('[BeaconService] Session not found:', code);
      throw new Error('SESSION_NOT_FOUND');
    }

    const sessionData = snap.data() as BeaconSession;
    if (new Date(sessionData.expiresAt).getTime() < Date.now() || sessionData.status === 'ended') {
      throw new Error('SESSION_EXPIRED');
    }

    // Add designated member to existing session in Firestore
    console.log('[BeaconService] Updating members in Firestore...');
    await updateDoc(sessionRef, {
      [`members.${member.id}`]: member,
    });
    console.log('[BeaconService] Successfully updated members.');

    const updatedSession: BeaconSession = {
      ...sessionData,
      members: {
        ...(sessionData.members || {}),
        [member.id]: member,
      },
    };

    this.cacheLocalSession(updatedSession);
    return updatedSession;
  }

  /**
   * Subscribe to real-time session updates from Firestore.
   * Tracks real members who join or move.
   */
  subscribeToSession(
    rawCode: string,
    memberId: string,
    onSuccess: (session: BeaconSession) => void,
    onExpired: () => void,
    onNotFound: (code: string) => void,
    onError: (err: any) => void
  ): Unsubscribe {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    console.log('[BeaconService] Subscribing to session:', code);
    const sessionRef = doc(db, 'beacon_sessions', code);

    return onSnapshot(
      sessionRef,
      (docSnap) => {
        if (docSnap.exists()) {
          const data = docSnap.data() as BeaconSession;
          console.log('[BeaconService] Received snapshot for:', code, 'Members count:', Object.keys(data.members || {}).length);
          if (new Date(data.expiresAt).getTime() < Date.now() || data.status === 'ended') {
            onExpired();
            return;
          }
          this.cacheLocalSession(data);
          onSuccess(data);
        } else {
          // If Firestore is still committing local writes, skip
          if (docSnap.metadata.hasPendingWrites) {
            return;
          }

          // Document does not exist in Firestore - strictly trigger onNotFound
          console.warn('[BeaconService] Snapshot document does not exist:', code);
          this.clearCachedSession();
          onNotFound(code);
        }
      },
      (err) => {
        console.error(`[BeaconService] Listener error for ${code}:`, err);
        onError(err);
      }
    );
  }

  /**
   * Syncs user's real GPS coordinates to Firestore
   */
  async updateMemberLocation(
    code: string,
    memberId: string,
    locationData: Partial<BeaconMember>
  ): Promise<void> {
    if (!code || !memberId) return;
    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      const updatePayload: Record<string, any> = {};
      Object.entries(locationData).forEach(([key, val]) => {
        updatePayload[`members.${memberId}.${key}`] = val;
      });
      updatePayload[`members.${memberId}.updatedAt`] = new Date().toISOString();
      
      console.log('[BeaconService] Updating location for member:', memberId);
      await updateDoc(sessionRef, updatePayload);
    } catch (e) {
      console.warn('[BeaconService] updateMemberLocation fallback:', e);
    }
  }

  /**
   * Remove self from session
   */
  async leaveSession(code: string, memberId: string): Promise<void> {
    console.log('[BeaconService] Leaving session:', code, 'Member:', memberId);
    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        [`members.${memberId}`]: deleteField(),
      });
      console.log('[BeaconService] Successfully removed member from Firestore.');
    } catch (e) {
      console.error('[BeaconService] leaveSession error:', e);
    }
    this.clearCachedSession();
  }

  /**
   * End session for all members (host only)
   */
  async endSession(code: string): Promise<void> {
    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        status: 'ended',
      });
    } catch (e) {
      console.warn('[BeaconService] endSession notice:', e);
    }
    this.clearCachedSession();
  }

  /**
   * Sends a real-time group chat message tied to the beacon/party code
   */
  async sendBeaconChatMessage(
    rawCode: string,
    message: {
      id: string;
      senderId: string;
      senderName: string;
      senderColor?: string;
      text: string;
      timestamp: string;
    }
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code || !message.text.trim()) return;

    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      const snap = await getDoc(sessionRef);
      if (snap.exists()) {
        const sessionData = snap.data() as BeaconSession;
        const currentMessages = sessionData.messages || [];
        const updatedMessages = [...currentMessages, message].slice(-100);

        await updateDoc(sessionRef, {
          messages: updatedMessages,
        });
      }
    } catch (e) {
      console.warn('[BeaconService] sendBeaconChatMessage fallback:', e);
    }
  }

  /**
   * Broadcasts who is currently keying/speaking on the party PTT radio
   */
  async updateRadioSpeakingState(
    rawCode: string,
    speaker: {
      id: string;
      name: string;
      color?: string;
      isSpeaking: boolean;
    }
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return;
    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        liveRadioSpeaker: {
          id: speaker.id,
          name: speaker.name,
          color: speaker.color || '#10b981',
          isSpeaking: speaker.isSpeaking,
          timestamp: Date.now(),
        },
      });
    } catch (e) {
      console.warn('[BeaconService] updateRadioSpeakingState notice:', e);
    }
  }

  /**
   * Dispatches a completed PTT voice transmission to the party session
   */
  async sendPartyVoiceDispatch(
    rawCode: string,
    dispatch: {
      id: string;
      senderId: string;
      senderName: string;
      senderColor?: string;
      audioData: string;
      durationSec: number;
    }
  ): Promise<void> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code || !dispatch.audioData) return;
    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        latestVoiceDispatch: {
          id: dispatch.id,
          senderId: dispatch.senderId,
          senderName: dispatch.senderName,
          senderColor: dispatch.senderColor || '#10b981',
          audioData: dispatch.audioData,
          durationSec: dispatch.durationSec,
          timestamp: Date.now(),
        },
        liveRadioSpeaker: {
          id: dispatch.senderId,
          name: dispatch.senderName,
          color: dispatch.senderColor || '#10b981',
          isSpeaking: false,
          timestamp: Date.now(),
        },
      });
    } catch (e) {
      console.warn('[BeaconService] sendPartyVoiceDispatch notice:', e);
    }
  }

  private cacheLocalSession(session: BeaconSession) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_SESSION, session.code);
      localStorage.setItem(LOCAL_STORAGE_KEY_CACHED_SESSION, JSON.stringify(session));
    } catch {}
  }

  getCachedLocalSession(): BeaconSession | null {
    try {
      const data = localStorage.getItem(LOCAL_STORAGE_KEY_CACHED_SESSION);
      return data ? JSON.parse(data) : null;
    } catch {
      return null;
    }
  }

  clearCachedSession() {
    try {
      localStorage.removeItem(LOCAL_STORAGE_KEY_SESSION);
      localStorage.removeItem(LOCAL_STORAGE_KEY_CACHED_SESSION);
    } catch {}
  }

  /**
   * Host "Assemble" ("Come to Me") toggle synced across the party session
   */
  async toggleAssembleRequest(
    rawCode: string,
    active: boolean,
    hostId: string,
    hostName: string
  ): Promise<NonNullable<BeaconSession['assembleRequest']>> {
    const code = rawCode.trim().toUpperCase();
    const payload = {
      active,
      triggeredAt: new Date().toISOString(),
      triggeredBy: hostId,
      hostName: hostName || 'Beacon Host',
    };

    try {
      const cached = this.getCachedLocalSession();
      if (cached && cached.code === code) {
        this.cacheLocalSession({
          ...cached,
          assembleRequest: payload,
        });
      }
    } catch {}

    const sessionRef = doc(db, 'beacon_sessions', code);
    await updateDoc(sessionRef, {
      assembleRequest: payload,
    });

    return payload;
  }

  /**
   * Immediately persists the latest GPS coordinates for a party member to localStorage + IndexedDB
   * so no last-known beacon location is lost if the mobile browser suspends the tab.
   */
  async savePartyLastKnownCoords(snapshot: {
    sessionCode?: string;
    memberId?: string;
    lat: number;
    lng: number;
    accuracy?: number | null;
    timestamp: number;
  }): Promise<void> {
    const lsKey = 'camgo_party_last_known_coords_v1';
    try {
      localStorage.setItem(lsKey, JSON.stringify(snapshot));
    } catch {}

    if (typeof window === 'undefined' || !('indexedDB' in window)) return;
    try {
      const req = indexedDB.open(PARTY_DB_NAME, PARTY_DB_VERSION);
      req.onupgradeneeded = () => {
        const dbInst = req.result;
        if (!dbInst.objectStoreNames.contains('coords')) {
          dbInst.createObjectStore('coords', { keyPath: 'id' });
        }
        if (!dbInst.objectStoreNames.contains('pending_pings')) {
          dbInst.createObjectStore('pending_pings', { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        try {
          const dbInst = req.result;
          const tx = dbInst.transaction('coords', 'readwrite');
          tx.objectStore('coords').put({ id: 'latest', ...snapshot });
          tx.oncomplete = () => dbInst.close();
          tx.onerror = () => dbInst.close();
        } catch {}
      };
    } catch {}
  }

  async getPartyLastKnownCoords(): Promise<{
    sessionCode?: string;
    memberId?: string;
    lat: number;
    lng: number;
    accuracy?: number | null;
    timestamp: number;
  } | null> {
    const lsKey = 'camgo_party_last_known_coords_v1';
    try {
      const raw = localStorage.getItem(lsKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (typeof parsed?.lat === 'number' && typeof parsed?.lng === 'number') {
          return parsed;
        }
      }
    } catch {}

    if (typeof window === 'undefined' || !('indexedDB' in window)) return null;
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(PARTY_DB_NAME, PARTY_DB_VERSION);
        req.onupgradeneeded = () => {
          const dbInst = req.result;
          if (!dbInst.objectStoreNames.contains('coords')) {
            dbInst.createObjectStore('coords', { keyPath: 'id' });
          }
          if (!dbInst.objectStoreNames.contains('pending_pings')) {
            dbInst.createObjectStore('pending_pings', { keyPath: 'id' });
          }
        };
        req.onsuccess = () => {
          try {
            const dbInst = req.result;
            const tx = dbInst.transaction('coords', 'readonly');
            const getReq = tx.objectStore('coords').get('latest');
            getReq.onsuccess = () => {
              const res = getReq.result;
              dbInst.close();
              resolve(res && typeof res.lat === 'number' ? res : null);
            };
            getReq.onerror = () => {
              dbInst.close();
              resolve(null);
            };
          } catch {
            resolve(null);
          }
        };
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  private openPartyDb(): Promise<IDBDatabase | null> {
    if (typeof window === 'undefined' || !('indexedDB' in window)) return Promise.resolve(null);
    return new Promise((resolve) => {
      try {
        const req = indexedDB.open(PARTY_DB_NAME, PARTY_DB_VERSION);
        req.onupgradeneeded = () => {
          const dbInst = req.result;
          if (!dbInst.objectStoreNames.contains('coords')) {
            dbInst.createObjectStore('coords', { keyPath: 'id' });
          }
          if (!dbInst.objectStoreNames.contains('pending_pings')) {
            dbInst.createObjectStore('pending_pings', { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }

  /**
   * Drop or move the single party Meetup Pin (Rally Point) in Firestore with local cache fallback.
   */
  async setMeetupPin(
    rawCode: string,
    pin: BeaconMeetupPin | null
  ): Promise<{ synced: boolean }> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return { synced: false };

    try {
      const cached = this.getCachedLocalSession();
      if (cached && cached.code === code) {
        this.cacheLocalSession({ ...cached, meetupPin: pin });
      }
    } catch {}

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: false };
    }

    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        meetupPin: pin === null ? deleteField() : pin,
      });
      return { synced: true };
    } catch (err) {
      console.warn('[BeaconService] setMeetupPin offline/fallback:', err);
      return { synced: false };
    }
  }

  /**
   * Sets the leader's Separation Alert ("Stray Alert") radius in meters (null or 0 = Off).
   */
  async setSeparationRadius(
    rawCode: string,
    radiusMeters: number | null
  ): Promise<{ synced: boolean }> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code) return { synced: false };
    const normalized = radiusMeters && radiusMeters > 0 ? radiusMeters : null;

    try {
      const cached = this.getCachedLocalSession();
      if (cached && cached.code === code) {
        this.cacheLocalSession({ ...cached, separationRadiusMeters: normalized });
      }
    } catch {}

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      return { synced: false };
    }

    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      await updateDoc(sessionRef, {
        separationRadiusMeters: normalized === null ? deleteField() : normalized,
      });
      return { synced: true };
    } catch (err) {
      console.warn('[BeaconService] setSeparationRadius offline/fallback:', err);
      return { synced: false };
    }
  }

  private async enqueuePendingPing(record: PendingPartyPingRecord): Promise<void> {
    const dbInst = await this.openPartyDb();
    if (!dbInst) return;
    return new Promise((resolve) => {
      try {
        const tx = dbInst.transaction('pending_pings', 'readwrite');
        tx.objectStore('pending_pings').put(record);
        tx.oncomplete = () => {
          dbInst.close();
          resolve();
        };
        tx.onerror = () => {
          dbInst.close();
          resolve();
        };
      } catch {
        dbInst.close();
        resolve();
      }
    });
  }

  async getPendingPingsCount(sessionCode?: string): Promise<number> {
    const dbInst = await this.openPartyDb();
    if (!dbInst) return 0;
    return new Promise((resolve) => {
      try {
        const tx = dbInst.transaction('pending_pings', 'readonly');
        const req = tx.objectStore('pending_pings').getAll();
        req.onsuccess = () => {
          const rows = (req.result || []) as PendingPartyPingRecord[];
          dbInst.close();
          if (sessionCode) {
            resolve(rows.filter((r) => r.sessionCode === sessionCode.toUpperCase()).length);
          } else {
            resolve(rows.length);
          }
        };
        req.onerror = () => {
          dbInst.close();
          resolve(0);
        };
      } catch {
        dbInst.close();
        resolve(0);
      }
    });
  }

  /**
   * Broadcasts a one-tap status ping (or low-battery auto-ping) to the party room.
   * Queues locally in IndexedDB when offline or when Firestore fails.
   */
  async sendStatusPing(
    rawCode: string,
    memberId: string,
    statusPing: BeaconStatusPing,
    coords?: PendingPartyPingRecord['coords']
  ): Promise<{ synced: boolean; queued: boolean }> {
    const code = rawCode.trim().toUpperCase().replace(/\s+/g, '');
    if (!code || !memberId) return { synced: false, queued: false };

    // Immediately update cached local session for responsive UI
    try {
      const cached = this.getCachedLocalSession();
      if (cached && cached.code === code && cached.members?.[memberId]) {
        this.cacheLocalSession({
          ...cached,
          members: {
            ...cached.members,
            [memberId]: {
              ...cached.members[memberId],
              statusPing,
              updatedAt: statusPing.timestamp,
              ...(coords
                ? {
                    latitude: coords.latitude,
                    longitude: coords.longitude,
                    accuracy: coords.accuracy,
                    batteryLevel:
                      coords.batteryLevel !== undefined
                        ? coords.batteryLevel
                        : cached.members[memberId].batteryLevel,
                    isCharging:
                      coords.isCharging !== undefined
                        ? coords.isCharging
                        : cached.members[memberId].isCharging,
                  }
                : {}),
            },
          },
        });
      }
    } catch {}

    const record: PendingPartyPingRecord = {
      id: `ping_${code}_${memberId}_${statusPing.type}_${Date.now()}`,
      sessionCode: code,
      memberId,
      statusPing,
      coords: coords || null,
      queuedAt: Date.now(),
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      await this.enqueuePendingPing(record);
      return { synced: false, queued: true };
    }

    try {
      const sessionRef = doc(db, 'beacon_sessions', code);
      const payload: Record<string, any> = {
        [`members.${memberId}.statusPing`]: statusPing,
        [`members.${memberId}.updatedAt`]: statusPing.timestamp,
      };
      if (coords) {
        payload[`members.${memberId}.latitude`] = coords.latitude;
        payload[`members.${memberId}.longitude`] = coords.longitude;
        payload[`members.${memberId}.accuracy`] = coords.accuracy;
        if (coords.batteryLevel !== undefined) {
          payload[`members.${memberId}.batteryLevel`] = coords.batteryLevel;
        }
        if (coords.isCharging !== undefined) {
          payload[`members.${memberId}.isCharging`] = coords.isCharging;
        }
      }
      await updateDoc(sessionRef, payload);
      return { synced: true, queued: false };
    } catch (err) {
      console.warn('[BeaconService] sendStatusPing queued offline:', err);
      await this.enqueuePendingPing(record);
      return { synced: false, queued: true };
    }
  }

  /**
   * Flushes queued IndexedDB status pings once connectivity returns.
   */
  async flushPendingPings(sessionCode?: string): Promise<number> {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return 0;
    const dbInst = await this.openPartyDb();
    if (!dbInst) return 0;

    const allRecords = await new Promise<PendingPartyPingRecord[]>((resolve) => {
      try {
        const tx = dbInst.transaction('pending_pings', 'readonly');
        const req = tx.objectStore('pending_pings').getAll();
        req.onsuccess = () => resolve((req.result || []) as PendingPartyPingRecord[]);
        req.onerror = () => resolve([]);
      } catch {
        resolve([]);
      }
    });

    const filtered = sessionCode
      ? allRecords.filter((r) => r.sessionCode === sessionCode.toUpperCase())
      : allRecords;

    if (filtered.length === 0) {
      dbInst.close();
      return 0;
    }

    // Sort oldest -> newest so latest ping wins on Firestore
    filtered.sort((a, b) => a.queuedAt - b.queuedAt);
    let syncedCount = 0;

    for (const rec of filtered) {
      try {
        const sessionRef = doc(db, 'beacon_sessions', rec.sessionCode);
        const payload: Record<string, any> = {
          [`members.${rec.memberId}.statusPing`]: rec.statusPing,
          [`members.${rec.memberId}.updatedAt`]: rec.statusPing.timestamp,
        };
        if (rec.coords) {
          payload[`members.${rec.memberId}.latitude`] = rec.coords.latitude;
          payload[`members.${rec.memberId}.longitude`] = rec.coords.longitude;
          payload[`members.${rec.memberId}.accuracy`] = rec.coords.accuracy;
          if (rec.coords.batteryLevel !== undefined) {
            payload[`members.${rec.memberId}.batteryLevel`] = rec.coords.batteryLevel;
          }
          if (rec.coords.isCharging !== undefined) {
            payload[`members.${rec.memberId}.isCharging`] = rec.coords.isCharging;
          }
        }
        await updateDoc(sessionRef, payload);

        await new Promise<void>((res) => {
          try {
            const tx = dbInst.transaction('pending_pings', 'readwrite');
            tx.objectStore('pending_pings').delete(rec.id);
            tx.oncomplete = () => res();
            tx.onerror = () => res();
          } catch {
            res();
          }
        });
        syncedCount += 1;
      } catch (err) {
        console.warn('[BeaconService] flushPendingPings retry deferred:', err);
        break;
      }
    }

    dbInst.close();
    return syncedCount;
  }

  /**
   * Reads the user's preferred emergency contact phone from saved override or Trail Safety Passport.
   */
  getPartyEmergencyContact(): string {
    try {
      const override = localStorage.getItem(LOCAL_STORAGE_KEY_EMERGENCY_CONTACT);
      if (override && override.trim()) return override.trim();
    } catch {}
    try {
      const trailSession = getCachedActiveTrailSession();
      const fromTrail = trailSession?.emergencyContactPhone || trailSession?.emergencyContact || '';
      if (fromTrail.trim()) return fromTrail.trim();
    } catch {}
    return '';
  }

  savePartyEmergencyContact(phone: string): void {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY_EMERGENCY_CONTACT, phone.trim());
    } catch {}
  }
}

export const beaconService = new BeaconService();


