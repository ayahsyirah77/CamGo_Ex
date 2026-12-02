export interface MedicalChargeItem {
  name: string;
  charge: string;
  note?: string;
}

export interface MedicalChargeGroup {
  id: string;
  title: string;
  subtitle?: string;
  items: MedicalChargeItem[];
}

export interface MedicalChargeSchedule {
  id: 'FA' | 'FB' | 'FC' | 'CARDIO';
  code: string;
  titleEn: string;
  titleBm: string;
  groups: MedicalChargeGroup[];
}

export const FOREIGNER_MEDICAL_SCHEDULES: MedicalChargeSchedule[] = [
  {
    id: 'FA',
    code: 'Schedule FA',
    titleEn: 'Outpatient Charges',
    titleBm: 'Caj Pesakit Luar (Jadual FA)',
    groups: [
      {
        id: 'fa-general',
        title: 'i) General treatment',
        items: [
          { name: 'Outpatient treatment', charge: '40' },
          { name: 'X-Ray services', charge: '15' },
          { name: 'X-Ray services (single projection)', charge: '40' },
          { name: 'Child health services', charge: '40' },
          { name: 'Obstetric & Gynaecology treatment', charge: '40' },
          { name: 'Post natal services', charge: '40' },
          { name: 'Other form of Immunisation services', charge: '40' },
          { name: 'Immunisation services for adults (on request)', charge: '100' },
          { name: 'Yellow fever immunisation', charge: '300' },
          { name: 'Typhoid immunisation', charge: '80' },
        ],
      },
      {
        id: 'fa-specialist',
        title: 'ii) Specialist treatment',
        subtitle: 'Outpatient specialist treatment (consultation and medication only; excluding investigations)',
        items: [
          { name: 'Outpatient specialist treatment — a) first visit', charge: '120' },
          { name: 'Outpatient specialist treatment — b) follow-up visit', charge: '120' },
          { name: 'Obstetric & Gynaecology treatment', charge: '15' },
          { name: 'Accident & emergency treatment', charge: '100' },
        ],
      },
    ],
  },
  {
    id: 'FB',
    code: 'Schedule FB',
    titleEn: 'Hospital Charges',
    titleBm: 'Caj Hospital (Jadual FB)',
    groups: [
      {
        id: 'fb-ward',
        title: 'i) Ward charges',
        items: [
          { name: '1 bedded room', charge: '320 per day' },
          { name: '2 bedded room', charge: '240 per day' },
          { name: '3 bedded room and more', charge: '200 per day' },
          { name: 'Labour room', charge: '300 per entry' },
          { name: 'Second Class', charge: '180 per day' },
          { name: 'Third Class', charge: '160 per day' },
        ],
      },
      {
        id: 'fb-delivery',
        title: 'ii) Delivery Charges',
        items: [
          { name: 'Normal delivery', charge: '2593' },
          { name: 'Caesarean', charge: '3021' },
          { name: 'Twins', charge: '2593' },
          { name: 'Forceps, vacuum or breech', charge: '2593' },
        ],
      },
      {
        id: 'fb-procedures',
        title: 'iii) Treatment or procedure charges',
        items: [
          { name: 'Dialysis Treatment', charge: '120' },
          { name: 'Intermittent peritoneal dialysis', charge: '300' },
          { name: 'Mammography', charge: '295' },
          { name: 'Pap smears', charge: '15' },
          { name: 'Ultrasound', charge: '100' },
          { name: 'Electrocardiogram (ECG) with report', charge: '80' },
          { name: 'Echocardiography', charge: '30' },
          { name: 'Echocardiogram', charge: '200' },
          { name: 'Echocardiogram transthoracic', charge: '230' },
          { name: 'Cardiotograph', charge: '120' },
          { name: 'Incision & Drainage', charge: '275' },
        ],
      },
      {
        id: 'fb-radiotherapy',
        title: 'iv) Radiotherapy charges',
        items: [
          { name: 'Radical Radiotherapy', charge: '3,000' },
          { name: 'Brachytherapy (High dose rate)', charge: '3,000' },
          { name: 'Brachytherapy (Low dose rate)', charge: '2,000' },
          { name: 'CT Simulation - Normal (without contrast)', charge: '1,500' },
          { name: 'CT Simulation - Complex (with contrast)', charge: '3,000' },
          { name: 'Stereotactic Radiosurgery (SRT) per fraction', charge: '500' },
          { name: 'IMRT / Rapid Arc per fraction', charge: '500' },
          { name: 'Iodine - 131 therapy (not Iodine scan) per session', charge: '800' },
        ],
      },
    ],
  },
  {
    id: 'FC',
    code: 'Schedule FC',
    titleEn: 'Dental & Traditional Medicine Charges',
    titleBm: 'Caj Rawatan Pergigian & Perubatan Tradisional (Jadual FC)',
    groups: [
      {
        id: 'fc-general-dental',
        title: 'Dental treatment charges (Schedule FC)',
        items: [
          { name: 'Registration', charge: '2' },
          { name: 'Intra oral X-ray — a) Per X-ray periapical / bite wing', charge: '10' },
          { name: 'Intra oral X-ray — b) Per occlusal X-ray', charge: '15' },
          { name: 'Temporary filling per tooth', charge: '15' },
          { name: 'Extraction per tooth', charge: '20-25' },
          { name: 'Filling per tooth', charge: '15-35' },
          { name: 'Whole mouth scaling', charge: '35' },
          { name: 'Endodontic treatment per tooth', charge: '50-500' },
          { name: 'Minor oral surgery', charge: '80-200' },
          { name: 'Soft tissue injuries', charge: '25' },
          { name: 'Orthodontic — Fixed appliances', charge: '4,000' },
          { name: 'Orthodontic — Removable appliances', charge: '2,500' },
        ],
      },
      {
        id: 'fc-specialist-dental',
        title: 'Dental specialist outpatient charges',
        items: [
          { name: 'a) Referral from Government Dental — First visit', charge: '60' },
          { name: 'a) Referral from Government Dental — Follow-up visit', charge: '20' },
          { name: 'b) Referral from private Government Dental Officer or Medical Officer — First visit', charge: '60' },
          { name: 'b) Referral from private Government Dental Officer or Medical Officer — Follow-up visit', charge: '20' },
          { name: 'c) Follow-up cases discharged from ward for each visit', charge: '20' },
        ],
      },
      {
        id: 'fc-treatment-types',
        title: 'Type of Treatment',
        items: [
          { name: 'Extraction Permanent tooth', charge: '50' },
          { name: 'Extraction Desidus tooth', charge: '25' },
          { name: 'Extraction - Complication', charge: '50' },
          { name: 'Restoration permanent tooth - single surface', charge: '75' },
          { name: 'Restoration - deciduous tooth', charge: '30' },
          { name: 'Scaling and polishing per arch', charge: '214' },
          { name: 'Soft splint', charge: '50' },
          {
            name: 'Crown / veneer - per unit (inclusive of temporary crown but excluding material and laboratory charges)',
            charge: '200',
          },
          { name: 'Root canal treatment - premolar', charge: '200' },
          { name: 'Pulpectomy - per tooth', charge: '200' },
          { name: 'Tooth bleaching (external) per arch', charge: '500' },
          { name: 'Reimplantation of tooth', charge: '200' },
        ],
      },
      {
        id: 'fc-tcm',
        title: 'Traditional and Complementary Medicine Services',
        items: [
          { name: 'Chronic disease treatment', charge: '50 per session' },
          { name: 'Post natal massage treatment', charge: '50 per session' },
          { name: 'Shirodhara', charge: '150 per session' },
          { name: 'Kiropraktik', charge: '150 per session' },
        ],
      },
      {
        id: 'fc-radiotherapy',
        title: 'iv) Radiotherapy charges',
        items: [
          { name: 'Radical Radiotherapy', charge: '3,000' },
          { name: 'Brachytherapy (High dose rate)', charge: '3,000' },
          { name: 'Brachytherapy (Low dose rate)', charge: '2,000' },
        ],
      },
    ],
  },
  {
    id: 'CARDIO',
    code: 'Cardiothoracic',
    titleEn: 'Cardiology and Cardiothoracic Charges',
    titleBm: 'Caj Kardiologi dan Kardiotorasik',
    groups: [
      {
        id: 'cardio-closed',
        title: 'CARDIOTHORIC SURGERIES — CLOSED HEART',
        items: [
          {
            name: 'Duct, Simple (Patent Ductus Arteriuos, Blalock Taussig, shunt)',
            charge: '7,500',
          },
          { name: 'Complex', charge: '10,000' },
        ],
      },
      {
        id: 'cardio-open',
        title: 'OPEN HEART',
        items: [
          { name: 'Coronary Artery Bypass Graft', charge: '15,000' },
          { name: 'Complex', charge: '10,000' },
        ],
      },
      {
        id: 'cardio-valve',
        title: 'Valve replacement & Thoracic surgery',
        items: [
          { name: 'Valve replacement — one valve', charge: '15,500' },
          { name: 'Valve replacement — Two valve', charge: '23,000' },
          { name: 'Valve replacement — Three valve', charge: '24,000' },
          { name: 'Valve repair', charge: '12,000' },
          { name: 'Aortic Root Surgery — without valve', charge: '17,500' },
          { name: 'Aortic Root Surgery — with valve', charge: '21,000' },
          { name: 'Thoracic surgery', charge: '8,000' },
        ],
      },
    ],
  },
];
