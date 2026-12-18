/** @type {import('next').NextConfig} */
function resolveAllowedOrigins() {
  const origins = new Set(["localhost:3000", "127.0.0.1:3000"]);

  const extraOrigins = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  for (const origin of extraOrigins) {
    origins.add(origin);
  }

  for (const rawUrl of [process.env.NEXTAUTH_URL, process.env.NEXT_PUBLIC_APP_URL]) {
    if (!rawUrl) continue;
    try {
      origins.add(new URL(rawUrl).host);
    } catch {
      // Ignore invalid URL strings at build time.
    }
  }

  return Array.from(origins);
}

const nextConfig = {
  output: "standalone",
  webpack: (config, { isServer }) => {
    if (isServer) {
      config.externals.push("ssh2", "cpu-features");
    }
    return config;
  },
  experimental: {
    serverActions: {
      allowedOrigins: resolveAllowedOrigins(),
    },
  },
  images: {
    remotePatterns: [{ protocol: "https", hostname: "**" }],
  },
};

export default nextConfig;
