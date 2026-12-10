import type { Metadata } from 'next';

import { IframeSdkProvider } from '@/components/iframe-sdk-provider';
import { UserProvider } from '@/lib/user-context';
import { Toaster } from '@/components/ui/sonner';
import { MusicProvider } from '@/components/home/daily-music';
import { CourseAssistant } from '@/components/course-assistant';

import './globals.css';
import '@/components/concert/concert-hall.css';
import '@/components/concert/student-modules.css';

export const metadata: Metadata = {
  title: '知音 · 教学智能体',
  description: '练琴记录、乐谱分析、练琴社区、音乐史地图与练琴数据分析一体化教学智能体',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN" className="dark">
      <body className={`antialiased`}>
        <IframeSdkProvider>
          <UserProvider><MusicProvider>{children}<CourseAssistant /><Toaster /></MusicProvider></UserProvider>
        </IframeSdkProvider>
      </body>
    </html>
  );
}
