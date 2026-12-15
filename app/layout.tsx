import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'mini-Atoms · 一句话生成可用的小应用',
  description: '输入需求，智能体澄清需求并流式生成可交互小应用：实时预览、多文件项目（目录查看 / ZIP 打包 / 按路径预览）、版本回滚与持久保存。',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
