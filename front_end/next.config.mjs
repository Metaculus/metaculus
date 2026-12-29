import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";

import { buildMarkdownRewrites } from "./src/agent_markdown/routes.mjs";

const withNextIntl = createNextIntlPlugin();
const integrationBuild = process.env.PLAYWRIGHT_BUILD === "1";

const AWS_STORAGE_BUCKET_NAME = process.env.AWS_STORAGE_BUCKET_NAME;
const AWS_S3_CUSTOM_DOMAIN = process.env.AWS_S3_CUSTOM_DOMAIN;
const NEXT_DEPLOYMENT_ID = process.env.NEXT_DEPLOYMENT_ID;

/** @type {import("next").NextConfig} */
const nextConfig = {
  trailingSlash: true,
  productionBrowserSourceMaps: !integrationBuild,
  // Frontend Checks runs next typegen and tsc in parallel with the integration job.
  typescript: { ignoreBuildErrors: integrationBuild },
  env: {
    // Do not add anything here. Buildtime environment variables are deprecated
  },
  // Native addon used to rasterize OG images; must load from node_modules
  serverExternalPackages: ["@resvg/resvg-js"],
  experimental: {
    staleTimes: {
      dynamic: 30,
      static: 180,
    },
    serverSourceMaps: !integrationBuild,
    serverActions: {
      bodySizeLimit: "3mb", // match GIF size limit on the server
    },
  },
  turbopack: {
    rules: {
      // *.svg is a React component, *.svg?url is a file. In CSS, always use ?url:
      // Turbopack can't tell a url() from an import.
      "*.svg": {
        condition: { not: { query: "?url" } },
        loaders: ["@svgr/webpack"],
        as: "*.js",
      },
    },
  },
  images: {
    qualities: [75, 100],
    remotePatterns: [
      {
        protocol: "https",
        hostname: "cdn.metaculus.com",
        pathname: "/**",
      },
      ...(AWS_STORAGE_BUCKET_NAME
        ? [
            {
              protocol: "https",
              hostname: `${AWS_STORAGE_BUCKET_NAME}.s3.amazonaws.com`,
              pathname: "/**",
            },
          ]
        : []),
      ...(AWS_S3_CUSTOM_DOMAIN
        ? [
            {
              protocol: "https",
              hostname: AWS_S3_CUSTOM_DOMAIN,
              pathname: "/**",
            },
          ]
        : []),
    ],
  },
  // TODO: remove when upgrading to Next.js 16.6, which sends this header itself
  // (vercel/next.js#102634). Without it, a tab from before a deploy can't tell that
  // a server action returned the new version's page, and may crash rendering it.
  async headers() {
    if (!NEXT_DEPLOYMENT_ID) return [];

    return [
      {
        source: "/:path*",
        has: [{ type: "header", key: "next-action" }],
        headers: [{ key: "x-nextjs-deployment-id", value: NEXT_DEPLOYMENT_ID }],
      },
    ];
  },
  async redirects() {
    return [
      {
        source: "/project/:slug",
        destination: "/tournament/:slug/",
        permanent: true,
      },
      {
        source: "/bridgewater-reg",
        destination: "/bridgewater/",
        permanent: true,
      },
      {
        source: "/aib",
        destination: "/futureeval/",
        permanent: true,
      },
      {
        source: "/aib/minibench/",
        destination: "/futureeval/minibench/",
        permanent: true,
      },
      {
        source: "/aib/contest-rules/",
        destination: "/notebooks/28751/futureeval-competition-rules/",
        permanent: true,
      },
      {
        source: "/pro-forecasters",
        destination: "/services/pro-forecasters/",
        permanent: true,
      },
      {
        source: "/security.txt",
        destination: "/.well-known/security.txt",
        permanent: true,
      },
    ];
  },
  async rewrites() {
    return {
      // Must run before filesystem routes so an Accept: text/markdown request
      // reaches the markdown handler instead of the page owning that path.
      beforeFiles: buildMarkdownRewrites(),
      // Previously a bare array, which Next treats as afterFiles
      afterFiles: [
        {
          source: "/index/:slug",
          destination: "/tournament/:slug",
        },
        {
          source: "/files/forecasting-owid-report.pdf",
          destination:
            "https://metaculus-public.s3.us-west-2.amazonaws.com/OWID%2Breport.pdf",
        },
      ],
    };
  },
};

export default withSentryConfig(withNextIntl(nextConfig), {
  org: "metaculus",
  project: "metaculus-frontend",
  silent: false,
  telemetry: false,
  sourcemaps: {
    // Turbopack adds the debug IDs, the production deploy uploads the maps.
    // `sentry-cli sourcemaps inject` can't do it: it misses maps with encoded names.
    disable: "disable-upload",
  },
});
