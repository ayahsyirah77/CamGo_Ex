import { useState, useRef, useEffect, useCallback } from 'react';
import { Language } from '../types';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error?: string;
}

interface SpeechRecognitionInstanceLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionConstructorLike = new () => SpeechRecognitionInstanceLike;

function getSpeechRecognitionConstructor(): SpeechRecognitionConstructorLike | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructorLike;
    webkitSpeechRecognition?: SpeechRecognitionConstructorLike;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

interface UseVoiceSearchOptions {
  language: Language;
  onTranscript: (transcript: string) => void;
}

export function useVoiceSearch({ language, onTranscript }: UseVoiceSearchOptions) {
  const isBm = language === 'bm';
  const isSupported = Boolean(getSpeechRecognitionConstructor());

  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [voiceError, setVoiceError] = useState<string | null>(null);

  const recognitionRef = useRef<SpeechRecognitionInstanceLike | null>(null);
  const latestTranscriptRef = useRef('');
  const didCommitRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  onTranscriptRef.current = onTranscript;

  const stopListening = useCallback(() => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // Ignore stop errors if recognition has already ended
    }
    setIsListening(false);
  }, []);

  const clearVoiceError = useCallback(() => {
    setVoiceError(null);
  }, []);

  useEffect(() => {
    return () => {
      try {
        recognitionRef.current?.abort();
      } catch {
        // Ignore cleanup errors
      }
      recognitionRef.current = null;
    };
  }, []);

  const startListening = useCallback(() => {
    const RecognitionCtor = getSpeechRecognitionConstructor();
    if (!RecognitionCtor) {
      setVoiceError(
        isBm
          ? 'Carian suara tidak disokong pada pelayar ini. Sila taip kata kunci carian anda.'
          : 'Voice search is not supported in this browser. Please type your search.'
      );
      return;
    }

    if (recognitionRef.current) {
      try {
        recognitionRef.current.abort();
      } catch {
        // Ignore previous instance abort errors
      }
      recognitionRef.current = null;
    }

    setVoiceError(null);
    setInterimTranscript('');
    latestTranscriptRef.current = '';
    didCommitRef.current = false;

    try {
      const recognition = new RecognitionCtor();
      recognition.lang = isBm ? 'ms-MY' : 'en-US';
      recognition.interimResults = true;
      recognition.continuous = false;
      recognition.maxAlternatives = 1;

      recognition.onstart = () => {
        setIsListening(true);
      };

      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i += 1) {
          const result = event.results[i];
          const text = result[0]?.transcript ?? '';
          if (result.isFinal) {
            finalText += `${text} `;
          } else {
            interimText += `${text} `;
          }
        }

        const combined = (finalText || interimText).trim();
        if (combined) {
          latestTranscriptRef.current = combined;
          setInterimTranscript(combined);
        }

        const committedFinal = finalText.trim();
        if (committedFinal && !didCommitRef.current) {
          didCommitRef.current = true;
          setInterimTranscript('');
          onTranscriptRef.current(committedFinal);
        }
      };

      recognition.onerror = (event) => {
        setIsListening(false);
        setInterimTranscript('');
        const code = event?.error || '';
        if (code === 'aborted') return;

        if (code === 'not-allowed' || code === 'service-not-allowed') {
          setVoiceError(
            isBm
              ? 'Akses mikrofon ditolak. Benarkan mikrofon dalam tetapan pelayar untuk carian suara.'
              : 'Microphone permission denied. Allow microphone access in browser settings for voice search.'
          );
        } else if (code === 'audio-capture') {
          setVoiceError(
            isBm
              ? 'Tiada mikrofon dikesan pada peranti ini.'
              : 'No microphone was detected on this device.'
          );
        } else if (code === 'no-speech') {
          setVoiceError(
            isBm
              ? 'Tiada suara dikesan. Ketik mikrofon dan bercakap dengan jelas untuk mencari.'
              : 'No speech detected. Tap the mic and speak clearly to search.'
          );
        } else if (code === 'network') {
          setVoiceError(
            isBm
              ? 'Carian suara memerlukan sambungan internet aktif.'
              : 'Voice search requires an active internet connection.'
          );
        } else {
          setVoiceError(
            isBm
              ? 'Carian suara tidak dapat dimulakan. Sila taip kata kunci carian.'
              : 'Could not complete voice search. Please type your query.'
          );
        }
      };

      recognition.onend = () => {
        setIsListening(false);
        const fallbackText = latestTranscriptRef.current.trim();
        if (!didCommitRef.current && fallbackText) {
          didCommitRef.current = true;
          onTranscriptRef.current(fallbackText);
        }
        setInterimTranscript('');
        recognitionRef.current = null;
      };

      recognitionRef.current = recognition;
      setIsListening(true);
      recognition.start();
    } catch {
      setIsListening(false);
      setInterimTranscript('');
      recognitionRef.current = null;
      setVoiceError(
        isBm
          ? 'Carian suara tidak tersedia buat masa ini. Sila taip carian anda.'
          : 'Voice search could not be started right now. Please type your search.'
      );
    }
  }, [isBm]);

  const toggleListening = useCallback(() => {
    if (isListening) {
      stopListening();
    } else {
      startListening();
    }
  }, [isListening, startListening, stopListening]);

  return {
    isSupported,
    isListening,
    interimTranscript,
    voiceError,
    startListening,
    stopListening,
    toggleListening,
    clearVoiceError,
  };
}
