type Ctx = { params: Promise<{ vid: string }> };

// 裸路径跳到带目录的入口，保证 index.html 里的相对路径（styles.css / app.js）解析正确
export async function GET(request: Request, { params }: Ctx) {
  const { vid } = await params;
  const url = new URL(request.url);
  return Response.redirect(`${url.origin}/preview/${vid}/index.html`, 307);
}
