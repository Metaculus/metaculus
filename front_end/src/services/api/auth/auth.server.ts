import "server-only";

import { ApiService } from "@/services/api/api_service";
import {
  AuthResponse,
  AuthTokens,
  EmailLinkVerifyResponse,
  SignUpResponse,
  SocialAuthResponse,
  SocialProvider,
  SocialProviderType,
} from "@/types/auth";
import { serverFetcher } from "@/utils/core/fetch/fetch.server";
import { GatedActionWire } from "@/utils/gated_actions";
import { encodeQueryParams } from "@/utils/navigation";

export type SignUpProps = {
  email: string;
  username: string;
  password: string;
  campaign_key?: string;
  campaign_data?: object;
  redirect_url?: string;
  invite_token?: string;
  newsletter_optin?: boolean;
  language?: string;
  app_theme?: string;
};

class ServerAuthApiClass extends ApiService {
  async refreshTokens(refreshToken: string) {
    return this.post<AuthTokens>(
      "/auth/refresh/",
      { refresh: refreshToken },
      {},
      { passAuthHeader: false }
    );
  }

  async getSocialProviders(redirect_uri: string): Promise<SocialProvider[]> {
    try {
      return await this.get<SocialProvider[]>(
        `/auth/social/?redirect_uri=${redirect_uri}`,
        {
          next: {
            revalidate: 3600,
          },
        }
      );
    } catch (err) {
      console.error("Error getting social providers:", err);
      return [];
    }
  }

  async verifyToken() {
    return this.get("/auth/verify_token/", {}, { includeLocale: false });
  }

  async exchangeSocialOauthCode(
    provider: SocialProviderType,
    code: string,
    redirect_uri: string,
    gated_action?: GatedActionWire | null,
    signup_source?: string | null
  ): Promise<SocialAuthResponse | null> {
    return this.post<
      SocialAuthResponse,
      {
        code: string;
        redirect_uri: string;
        gated_action?: GatedActionWire | null;
        signup_source?: string;
      }
    >(
      `/auth/social/${provider}/`,
      {
        code,
        redirect_uri,
        ...(gated_action ? { gated_action } : {}),
        ...(signup_source ? { signup_source } : {}),
      },
      {},
      { passAuthHeader: false }
    );
  }

  async resendActivationEmail(login: string, redirect_url: string) {
    return this.post<AuthResponse, { login: string; redirect_url: string }>(
      "/auth/signup/resend/",
      {
        login,
        redirect_url,
      }
    );
  }

  async signIn(login: string, password: string) {
    return this.post<AuthResponse, { login: string; password: string }>(
      "/auth/login/token/",
      { login, password },
      {},
      { passAuthHeader: false }
    );
  }

  async signUp(props: SignUpProps, turnstileHeaders: HeadersInit) {
    return this.post<SignUpResponse, SignUpProps>(
      "/auth/signup/",
      props,
      { headers: turnstileHeaders },
      { passAuthHeader: false }
    );
  }

  async activateAccount(userId: string, token: string) {
    return this.post<AuthResponse, { user_id: string; token: string }>(
      "/auth/signup/activate/",
      { user_id: userId, token },
      {},
      { passAuthHeader: false }
    );
  }

  async requestEmailLink(
    body: {
      email: string;
      redirect_url?: string | null;
      gated_action?: GatedActionWire | null;
    },
    headers: HeadersInit
  ) {
    return this.post<null>(
      "/auth/email-link/",
      body,
      { headers },
      { passAuthHeader: false }
    );
  }

  async verifyEmailLink(userId: string, token: string) {
    return this.post<
      EmailLinkVerifyResponse,
      { user_id: string; token: string }
    >(
      "/auth/email-link/verify/",
      { user_id: userId, token },
      {},
      { passAuthHeader: false }
    );
  }

  async passwordResetRequest(login: string) {
    return this.post<null, { login: string }>(
      "/auth/password-reset/",
      { login },
      {},
      { passAuthHeader: false }
    );
  }

  async passwordResetVerifyToken(user_id: number, token: string) {
    return this.get<null>(
      `/auth/password-reset/change/?user_id=${user_id}&token=${token}`
    );
  }

  async passwordResetConfirm(
    user_id: number,
    token: string,
    password: string
  ): Promise<AuthResponse> {
    return this.post<AuthResponse>(
      `/auth/password-reset/change/?user_id=${user_id}&token=${token}`,
      { password },
      {},
      { passAuthHeader: false }
    );
  }

  async checkEmailChangeRollback(token: string) {
    return this.get<{ old_email: string; new_email: string }>(
      `/auth/email-change/rollback/${encodeQueryParams({ token })}`,
      {},
      { passAuthHeader: false }
    );
  }

  async rollbackEmailChange(token: string, password: string) {
    return this.post<AuthResponse, { token: string; password: string }>(
      "/auth/email-change/rollback/",
      { token, password },
      {},
      { passAuthHeader: false }
    );
  }

  async inviteUsers(emails: string[]) {
    return this.post(`/auth/invite/`, {
      emails,
    });
  }

  async simplifiedSignUp(
    username: string,
    auth_token: string
  ): Promise<SignUpResponse> {
    return this.post<SignUpResponse, { username: string; auth_token: string }>(
      "/auth/signup/simplified/",
      { username, auth_token },
      {},
      { passAuthHeader: false }
    );
  }

  async getApiKey(): Promise<{ key: string | null }> {
    return this.get<{ key: string | null }>("/auth/api-key/");
  }

  async rotateApiKey(): Promise<{ key: string }> {
    return this.post<{ key: string }>("/auth/api-key/rotate/", {});
  }

  async logout(): Promise<void> {
    await this.post("/auth/logout/", {});
  }
}

const ServerAuthApi = new ServerAuthApiClass(serverFetcher);
export default ServerAuthApi;
