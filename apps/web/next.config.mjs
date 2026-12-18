/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Batch matching can make multiple provider requests per listing.
    proxyTimeout: 15 * 60 * 1000,
  },
  async rewrites() {
    const backendUrl = process.env.API_INTERNAL_URL || "http://api:8000";
    return [
      {
        source: "/api/backend/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
