import React from 'react';
import {
  MitOcwLogo,
  StanfordOnlineLogo,
  CourseraLogo,
  DeepLearningAiLogo,
  HarvardLogo,
  CmuDbLogo,
  CustomPdfLogo,
} from '../components/Brand/UniversityPartnerLogos';

export interface UniversityPartner {
  id: string;
  name: string;
  subtitle: string;
  Logo: React.FC<{ size?: number; className?: string }>;
  accentColor: string;
}

export const UNIVERSITY_PARTNERS: UniversityPartner[] = [
  { id: 'mit-ocw', name: 'MIT OpenCourseWare', subtitle: '6.006 / 6.046 & Distributed Systems', Logo: MitOcwLogo, accentColor: '#A31F34' },
  { id: 'stanford-online', name: 'Stanford Online', subtitle: 'CS106B / CS144 Networking', Logo: StanfordOnlineLogo, accentColor: '#8C1515' },
  { id: 'coursera', name: 'Coursera Specializations', subtitle: 'Deep Learning & Algorithms', Logo: CourseraLogo, accentColor: '#0056D2' },
  { id: 'deeplearning-ai', name: 'DeepLearning.AI', subtitle: 'Neural Networks & LLM Engineering', Logo: DeepLearningAiLogo, accentColor: '#EF4444' },
  { id: 'harvard', name: 'Harvard University', subtitle: 'CS50 & Operating Systems Research', Logo: HarvardLogo, accentColor: '#A51C30' },
  { id: 'cmu-db', name: 'CMU Database Group', subtitle: '15-445/645 Database Storage Engines', Logo: CmuDbLogo, accentColor: '#C41230' },
  { id: 'custom-pdf', name: 'Custom PDF Uploads', subtitle: 'Any Textbook, Whitepaper, or Homework', Logo: CustomPdfLogo, accentColor: '#DC2626' },
];

const PLATFORM_STYLES: Array<{
  matches: string[];
  Logo: React.FC<{ size?: number; className?: string }>;
  bannerGrad: string;
}> = [
  { matches: ['deeplearning'], Logo: DeepLearningAiLogo, bannerGrad: 'linear-gradient(135deg, #4F46E5 0%, #7C3AED 100%)' },
  { matches: ['mit'], Logo: MitOcwLogo, bannerGrad: 'linear-gradient(135deg, #A31F34 0%, #7A1224 100%)' },
  { matches: ['stanford'], Logo: StanfordOnlineLogo, bannerGrad: 'linear-gradient(135deg, #8C1515 0%, #5E0D0D 100%)' },
  { matches: ['harvard'], Logo: HarvardLogo, bannerGrad: 'linear-gradient(135deg, #A51C30 0%, #6E0F1E 100%)' },
  { matches: ['cmu', 'carnegie'], Logo: CmuDbLogo, bannerGrad: 'linear-gradient(135deg, #C41230 0%, #8A0A20 100%)' },
  { matches: ['coursera'], Logo: CourseraLogo, bannerGrad: 'linear-gradient(135deg, #0056D2 0%, #003E99 100%)' },
  { matches: ['custom', 'pdf'], Logo: CustomPdfLogo, bannerGrad: 'linear-gradient(135deg, #DC2626 0%, #991B1B 100%)' },
];

const DEFAULT_BANNER_GRAD = 'linear-gradient(135deg, #191919 0%, #000000 100%)';

const findPlatformStyle = (platform?: string) => {
  if (!platform) return undefined;
  const p = platform.toLowerCase();
  return PLATFORM_STYLES.find((entry) => entry.matches.some((kw) => p.includes(kw)));
};

export const getPlatformLogoComponent = (
  platform?: string
): React.FC<{ size?: number; className?: string }> | null =>
  findPlatformStyle(platform)?.Logo ?? null;

export const getPlatformBannerGradient = (platform?: string): string =>
  findPlatformStyle(platform)?.bannerGrad ?? DEFAULT_BANNER_GRAD;
