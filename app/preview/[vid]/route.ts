type Ctx = { params: Promise<{ vid: string }> };

// 裸路径跳到带目录的入口，保证 index.html 里的相对路径（styles.css / app.js）解析正确
// 用相对 Location，避免反向代理/隧道下按内网 origin 跳转到 localhost
export async function GET(_request: Request, { params }: Ctx) {
  const { vid } = await params;
  return new Response(null, {
    status: 307,
    headers: { Location: `/preview/${encodeURIComponent(vid)}/index.html` },
  });
}
