/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static export: FastAPI serves this output directory directly at the
  // same origin as /api/*, so no CORS and no rewrites are needed in
  // production. See backend/app/main.py's TODO for the StaticFiles mount.
  output: "export",
  images: {
    unoptimized: true,
  },
  async rewrites() {
    // Only exercised by `next dev` (a real Node server). Next.js silently
    // skips rewrites when producing a static `output: 'export'` build, so
    // this has no effect on `next build` / the production artifact -- it
    // exists purely so `npm run dev` can proxy /api/* to the FastAPI
    // backend running on port 8000 without needing CORS configuration
    // there either.
    return [
      {
        source: "/api/:path*",
        destination: "http://localhost:8000/api/:path*",
      },
    ];
  },
};

module.exports = nextConfig;
