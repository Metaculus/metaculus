import { withSentryConfig } from "@sentry/nextjs/config";
import createNextIntlPlugin from "next-intl/plugin";

import { buildMarkdownRewrites } from "./src/agent_markdown/routes.mjs";

const withNextIntl = createNextIntlPlugin();
const integrationBuild = process.env.PLAYWRIGHT_BUILD === "1";

const AWS_STORAGE_BUCKET_NAME = process.env.AWS_STORAGE_BUCKET_NAME;
const AWS_S3_CUSTOM_DOMAIN = process.env.AWS_S3_CUSTOM_DOMAIN;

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
  webpack: (config, { buildId, webpack }) => {
    // propagate buildId to environment so we could trigger prompt message on outdated version
    config.plugins.push(
      new webpack.DefinePlugin({
        "process.env.BUILD_ID": JSON.stringify(buildId),
      })
    );

    config.output.filename = config.output.filename.replace(
      "[chunkhash]",
      buildId
    );

    // Grab the existing rule that handles SVG imports
    const fileLoaderRule = config.module.rules.find((rule) =>
      rule.test?.test?.(".svg")
    );

    config.module.rules.push(
      // Reapply the existing rule, but only for svg imports ending in ?url
      {
        ...fileLoaderRule,
        test: /\.svg$/i,
        resourceQuery: /url/, // *.svg?url
      },
      // Convert all other *.svg imports to React components
      {
        test: /\.svg$/i,
        issuer: fileLoaderRule.issuer,
        resourceQuery: { not: [...fileLoaderRule.resourceQuery.not, /url/] }, // exclude if *.svg?url
        use: ["@svgr/webpack"],
      }
    );

    // Modify the file loader rule to ignore *.svg, since we have it handled now.
    fileLoaderRule.exclude = /\.svg$/i;

    return config;
  },
};

export default withSentryConfig(withNextIntl(nextConfig), {
  org: "metaculus",
  project: "metaculus-frontend",
  silent: false,
  telemetry: false,
  sourcemaps: {
    disable: true,
  },
});
