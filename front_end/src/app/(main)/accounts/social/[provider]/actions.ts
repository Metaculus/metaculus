"use server";

import { cookies } from "next/headers";

import ServerAuthApi from "@/services/api/auth/auth.server";
import ServerProfileApi from "@/services/api/profile/profile.server";
import { getAuthCookieManager } from "@/services/auth_tokens";
import { SocialProviderType } from "@/types/auth";
import { GatedActionInput } from "@/types/gated_actions";
import { assertValidCsrfNonce, CSRF_COOKIE_NAME } from "@/utils/csrf";
import {
  EMAIL_CAPTURE_SIGNUP_SOURCE,
  mapGatedActionToWire,
} from "@/utils/gated_actions";
import { getPublicSettings } from "@/utils/public_settings.server";

export async function exchangeSocialOauthCode(
  provider: SocialProviderType,
  code: string,
  nonce: string,
  gatedAction?: GatedActionInput | null,
  signupSource?: typeof EMAIL_CAPTURE_SIGNUP_SOURCE | null
) {
  const cookieStore = await cookies();
  assertValidCsrfNonce(cookieStore.get(CSRF_COOKIE_NAME)?.value, nonce);

  const { PUBLIC_APP_URL } = getPublicSettings();
  const response = await ServerAuthApi.exchangeSocialOauthCode(
    provider,
    code,
    `${PUBLIC_APP_URL}/accounts/social/${provider}`,
    gatedAction ? mapGatedActionToWire(gatedAction) : null,
    signupSource ?? null
  );

  if (response?.tokens) {
    const authManager = await getAuthCookieManager();
    authManager.setAuthTokens(response.tokens);
  }

  if (!response?.is_new_account) {
    return { shouldTrackSignup: false };
  }

  // Password signups are tracked on form submit, older ones have no method
  const user = await ServerProfileApi.getMyProfile().catch(() => null);
  const signupMethod = user?.metadata?.signup_details?.method;
  return { shouldTrackSignup: !!signupMethod && signupMethod !== "password" };
}
