import React from 'react';

/**
 * 1. MIT OpenCourseWare Logo
 * Iconic Muriel Cooper 7-bar geometry in official MIT Cardinal Red (#A31F34)
 */
export const MitOcwLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={Math.round(size * 1.35)}
    height={size}
    viewBox="0 0 28 20"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="MIT OpenCourseWare"
  >
    {/* M */}
    <rect x="0" y="0" width="3.2" height="20" rx="0.5" fill="#A31F34" />
    <rect x="4.8" y="7" width="3.2" height="13" rx="0.5" fill="#A31F34" />
    <rect x="9.6" y="0" width="3.2" height="20" rx="0.5" fill="#A31F34" />
    {/* I */}
    <rect x="14.4" y="0" width="3.2" height="20" rx="0.5" fill="#A31F34" />
    {/* T */}
    <rect x="19.2" y="0" width="3.2" height="6.5" rx="0.5" fill="#A31F34" />
    <rect x="24" y="0" width="3.2" height="20" rx="0.5" fill="#A31F34" />
  </svg>
);

/**
 * 2. Stanford Online Logo
 * Official Stanford Cardinal 'S' (#8C1515) with the California Redwood Tree (#007C59)
 */
export const StanfordOnlineLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="Stanford Online"
  >
    {/* Stanford Block S in Cardinal Red */}
    <path
      d="M4.5 3h15a1 1 0 0 1 1 1v4a1 1 0 0 1-1 1h-8v3h8a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1v-4a1 1 0 0 1 1-1h8v-3h-8a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z"
      fill="#8C1515"
    />
    {/* California Redwood Pine Tree in Stanford Forest Green */}
    <path
      d="M12 1.5l-2.6 4.5h1.6l-3.2 4.8h1.8l-3.6 5.2h4.2v4.5h3.6V16h4.2l-3.6-5.2h1.8L13 6h1.6L12 1.5z"
      fill="#007C59"
    />
  </svg>
);

/**
 * 3. Coursera Specializations Logo
 * Signature geometric Coursera continuous loop emblem in Royal Blue (#0056D2)
 */
export const CourseraLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="Coursera Specializations"
  >
    <path
      d="M12 2.2C6.59 2.2 2.2 6.59 2.2 12s4.39 9.8 9.8 9.8c4.08 0 7.6-2.48 9.1-6.04l-3.56-1.54A5.92 5.92 0 0 1 12 17.8c-3.2 0-5.8-2.6-5.8-5.8s2.6-5.8 5.8-5.8c2.4 0 4.48 1.46 5.4 3.55l3.58-1.5C19.46 4.64 15.98 2.2 12 2.2z"
      fill="#0056D2"
    />
    <circle cx="16.5" cy="12" r="2.8" fill="#0056D2" />
  </svg>
);

/**
 * 4. DeepLearning.AI Logo
 * Isometric 3D faceted neural cube in Coral Red (#EF4444), Blue (#2563EB), and Amber (#F59E0B)
 */
export const DeepLearningAiLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="DeepLearning.AI"
  >
    {/* Top Diamond Face - Coral Red */}
    <path d="M12 2.2L20.2 6.9L12 11.6L3.8 6.9L12 2.2Z" fill="#EF4444" />
    {/* Bottom-Left Diamond Face - Royal Blue */}
    <path d="M3.8 6.9L12 11.6V21.2L3.8 16.5V6.9Z" fill="#2563EB" />
    {/* Bottom-Right Diamond Face - Warm Amber / Orange */}
    <path d="M20.2 6.9L12 11.6V21.2L20.2 16.5V6.9Z" fill="#F59E0B" />
  </svg>
);

/**
 * 5. Harvard University Logo
 * Classic Harvard Crimson Shield (#A51C30) with Veritas 3 Open Books
 */
export const HarvardLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={Math.round(size * 0.9)}
    height={size}
    viewBox="0 0 24 27"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="Harvard University"
  >
    {/* Harvard Shield */}
    <path
      d="M12 1L3 4.5v10.5c0 7 4.5 10.8 9 12 4.5-1.2 9-5 9-12V4.5L12 1z"
      fill="#A51C30"
    />
    {/* Book 1 - Top Left */}
    <rect x="6.2" y="6.8" width="4.8" height="4.2" rx="0.6" fill="#FFFFFF" />
    <line x1="7" y1="8.3" x2="10.2" y2="8.3" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />
    <line x1="7" y1="9.6" x2="10.2" y2="9.6" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />

    {/* Book 2 - Top Right */}
    <rect x="13" y="6.8" width="4.8" height="4.2" rx="0.6" fill="#FFFFFF" />
    <line x1="13.8" y1="8.3" x2="17" y2="8.3" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />
    <line x1="13.8" y1="9.6" x2="17" y2="9.6" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />

    {/* Book 3 - Bottom Center */}
    <rect x="9.6" y="13.2" width="4.8" height="4.2" rx="0.6" fill="#FFFFFF" />
    <line x1="10.4" y1="14.7" x2="13.6" y2="14.7" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />
    <line x1="10.4" y1="16" x2="13.6" y2="16" stroke="#A51C30" strokeWidth="0.7" strokeLinecap="round" />
  </svg>
);

/**
 * 6. CMU Database Group Logo
 * Carnegie Mellon Tartan Red (#C41230) with 3-tier database engine storage cylinder stack
 */
export const CmuDbLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="CMU Database Group"
  >
    <rect width="24" height="24" rx="5" fill="#C41230" />
    {/* Tier 1 disk */}
    <ellipse cx="12" cy="7" rx="6.5" ry="2.2" fill="#FFFFFF" />
    {/* Tier 2 disk */}
    <path d="M5.5 7v3.8c0 1.2 2.9 2.2 6.5 2.2s6.5-1 6.5-2.2V7" stroke="#FFFFFF" strokeWidth="1.6" fill="none" />
    {/* Tier 3 disk */}
    <path d="M5.5 11v3.8c0 1.2 2.9 2.2 6.5 2.2s6.5-1 6.5-2.2V11" stroke="#FFFFFF" strokeWidth="1.6" fill="none" />
  </svg>
);

/**
 * 7. Custom PDF Uploads Logo
 * Crisp document badge with upload arrow in ruby/slate
 */
export const CustomPdfLogo: React.FC<{ size?: number; className?: string }> = ({ size = 20, className }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    style={{ flexShrink: 0 }}
    aria-label="Custom PDF Uploads"
  >
    <rect width="24" height="24" rx="5" fill="#FEF2F2" stroke="#FECACA" strokeWidth="1" />
    {/* Document sheet */}
    <path
      d="M7.5 4.5h6l4 4v10a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z"
      fill="#FFFFFF"
      stroke="#DC2626"
      strokeWidth="1.3"
      strokeLinejoin="round"
    />
    <path d="M13.5 4.5v4h4" stroke="#DC2626" strokeWidth="1.3" strokeLinejoin="round" />
    {/* Upload arrow */}
    <path
      d="M11.5 15.5V10.5m-2 2l2-2 2 2"
      stroke="#DC2626"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

export interface UniversityPartner {
  id: string;
  name: string;
  subtitle: string;
  Logo: React.FC<{ size?: number; className?: string }>;
  accentColor: string;
}

export const UNIVERSITY_PARTNERS: UniversityPartner[] = [
  {
    id: 'mit-ocw',
    name: 'MIT OpenCourseWare',
    subtitle: '6.006 / 6.046 & Distributed Systems',
    Logo: MitOcwLogo,
    accentColor: '#A31F34',
  },
  {
    id: 'stanford-online',
    name: 'Stanford Online',
    subtitle: 'CS106B / CS144 Networking',
    Logo: StanfordOnlineLogo,
    accentColor: '#8C1515',
  },
  {
    id: 'coursera',
    name: 'Coursera Specializations',
    subtitle: 'Deep Learning & Algorithms',
    Logo: CourseraLogo,
    accentColor: '#0056D2',
  },
  {
    id: 'deeplearning-ai',
    name: 'DeepLearning.AI',
    subtitle: 'Neural Networks & LLM Engineering',
    Logo: DeepLearningAiLogo,
    accentColor: '#EF4444',
  },
  {
    id: 'harvard',
    name: 'Harvard University',
    subtitle: 'CS50 & Operating Systems Research',
    Logo: HarvardLogo,
    accentColor: '#A51C30',
  },
  {
    id: 'cmu-db',
    name: 'CMU Database Group',
    subtitle: '15-445/645 Database Storage Engines',
    Logo: CmuDbLogo,
    accentColor: '#C41230',
  },
  {
    id: 'custom-pdf',
    name: 'Custom PDF Uploads',
    subtitle: 'Any Textbook, Whitepaper, or Homework',
    Logo: CustomPdfLogo,
    accentColor: '#DC2626',
  },
];

export const getPlatformLogoComponent = (
  platform?: string
): React.FC<{ size?: number; className?: string }> | null => {
  if (!platform) return null;
  const p = platform.toLowerCase();
  if (p.includes('mit')) return MitOcwLogo;
  if (p.includes('stanford')) return StanfordOnlineLogo;
  if (p.includes('coursera')) return CourseraLogo;
  if (p.includes('deeplearning')) return DeepLearningAiLogo;
  if (p.includes('harvard')) return HarvardLogo;
  if (p.includes('cmu') || p.includes('carnegie')) return CmuDbLogo;
  if (p.includes('custom') || p.includes('pdf')) return CustomPdfLogo;
  return null;
};
