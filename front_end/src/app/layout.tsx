import { config } from "@fortawesome/fontawesome-svg-core";
import "@fortawesome/fontawesome-svg-core/styles.css";
import { GoogleAnalytics } from "@next/third-parties/google";
import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Script from "next/script";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages } from "next-intl/server";
import NextTopLoader from "nextjs-toploader";
import { NuqsAdapter } from "nuqs/adapters/next/app";
import { Toaster } from "react-hot-toast";

import "./globals.css";
import "./does_not_exist.css";

import GlobalModals from "@/components/global_modals";
import GoogleTagManager from "@/components/google_tag_manager";
import { OutdatedPageListener } from "@/components/outdated_page_notice";
import PublicSettingsScript from "@/components/public_settings_script";
import QueryClientProviderWrapper from "@/components/query_client_provider";
import ServerActionChallenge from "@/components/server_action_challenge";
import SimplifiedSignupModal from "@/components/simplified_signup_modal";
import AppThemeProvider from "@/components/theme_provider";
import { TailwindIndicator } from "@/components/ui/tailwind-indicator";
import { METAC_COLORS } from "@/constants/colors";
import { FEED_LAYOUT_COOKIE } from "@/constants/posts_feed";
import AuthProvider from "@/contexts/auth_context";
import FeedLayoutProvider from "@/contexts/feed_layout_context";
import ModalProvider from "@/contexts/modal_context";
import NavigationProvider from "@/contexts/navigation_context";
import PolyfillProvider from "@/contexts/polyfill";
import CSPostHogProvider from "@/contexts/posthog_context";
import PublicSettingsProvider from "@/contexts/public_settings_context";
import { TranslationsBannerProvider } from "@/contexts/translations_banner_context";
import ServerProfileApi from "@/services/api/profile/profile.server";
import { LanguageService } from "@/services/language_service";
import { CurrentUser } from "@/types/users";
import { logError } from "@/utils/core/errors";
import { getFontsString } from "@/utils/fonts";
import { getPostHogIdentity } from "@/utils/posthog_identity";
import { getPublicSettings } from "@/utils/public_settings.server";

import { AllBWPixelTagsForRegisteredUsers } from "./(campaigns-registration)/(bridgewater)/bridgewater/components/pixels-tags";
import RedditPageTracker from "./(main)/services/components/reddit_page_tracker";

config.autoAddCss = false;

export async function generateMetadata(): Promise<Metadata> {
  const publicSettings = getPublicSettings();

  return {
    title: "Metaculus",
    description: "Metaculus",
    openGraph: {
      images: {
        width: 1200,
        height: 630,
        url: "/images/metaculus-og-image.jpg",
        alt: "Metaculus",
      },
    },
    twitter: {
      images: {
        width: 1200,
        height: 630,
        url: "/images/metaculus-og-image.jpg",
        alt: "Metaculus",
      },
      card: "summary_large_image",
    },
    metadataBase: new URL(publicSettings.PUBLIC_APP_URL),
    robots: publicSettings.PUBLIC_DISALLOW_ALL_BOTS
      ? { index: false, follow: true }
      : null,
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await getLocale();
  const messages = await getMessages();

  let user: CurrentUser | null = null;
  try {
    user = await ServerProfileApi.getMyProfile();
  } catch (err) {
    logError(err);
  }

  // Cross-session language synchronization
  await LanguageService.syncUserLanguagePreference(user, locale);
  const publicSettings = getPublicSettings();

  const cookieStore = await cookies();
  const feedLayoutCookie = cookieStore.get(FEED_LAYOUT_COOKIE)?.value;
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={locale}
      className={`${getFontsString()} !pe-0 font-sans [scrollbar-gutter:stable]`}
      // required by next-themes
      // https://github.com/pacocoursey/next-themes?tab=readme-ov-file#with-app
      suppressHydrationWarning
    >
      <head>
        <PublicSettingsScript publicSettings={publicSettings} nonce={nonce} />
        {/* Set default consent mode before GA loads */}
        <Script id="default-consent" strategy="beforeInteractive">
          {`
              window.dataLayer = window.dataLayer || [];
              function gtag(){ 
                dataLayer.push(arguments); 
              }
              gtag('consent', 'default', {
                'analytics_storage': 'denied',
                'ad_storage': 'denied'
              });
            `}
        </Script>
      </head>
      <body className="min-h-screen w-full bg-blue-200 dark:bg-blue-50-dark print:bg-white">
        <NuqsAdapter>
          <QueryClientProviderWrapper>
            <PolyfillProvider>
              <CSPostHogProvider
                locale={locale}
                identity={user ? getPostHogIdentity(user, locale) : null}
              >
                <AuthProvider user={user} locale={locale}>
                  <AppThemeProvider nonce={nonce}>
                    <NextIntlClientProvider messages={messages}>
                      <PublicSettingsProvider settings={publicSettings}>
                        <ModalProvider>
                          <NavigationProvider>
                            <FeedLayoutProvider cookieLayout={feedLayoutCookie}>
                              <TranslationsBannerProvider>
                                <NextTopLoader
                                  showSpinner={false}
                                  color={METAC_COLORS.blue["500"].DEFAULT}
                                />
                                {/* Before children: its effect has to wrap fetch before theirs call actions */}
                                <ServerActionChallenge />
                                {children}
                                <GlobalModals />
                                <SimplifiedSignupModal />
                                <Toaster />
                                <OutdatedPageListener />
                                <GoogleTagManager />
                                <RedditPageTracker />
                              </TranslationsBannerProvider>
                            </FeedLayoutProvider>
                          </NavigationProvider>
                        </ModalProvider>
                      </PublicSettingsProvider>
                    </NextIntlClientProvider>
                  </AppThemeProvider>
                </AuthProvider>
                {/* TODO: remove this after the campaign is over */}
                <AllBWPixelTagsForRegisteredUsers />
              </CSPostHogProvider>
            </PolyfillProvider>
          </QueryClientProviderWrapper>
        </NuqsAdapter>
        <TailwindIndicator />
      </body>
      {!!publicSettings.PUBLIC_GOOGLE_MEASUREMENT_ID && (
        <GoogleAnalytics gaId={publicSettings.PUBLIC_GOOGLE_MEASUREMENT_ID} />
      )}
    </html>
  );
}
