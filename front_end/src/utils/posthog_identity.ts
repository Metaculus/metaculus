import { CurrentUser, InterfaceType } from "@/types/users";

export type PostHogIdentity = {
  distinctId: string;
  properties: {
    username: string;
    is_superuser: boolean;
    is_staff: boolean;
    interface_type: InterfaceType;
    locale?: string;
    language?: string;
  };
};

// Single source for the identity sent to posthog.identify(), shared by the
// PostHog provider (on SDK load) and the auth context (on login changes)
export function getPostHogIdentity(
  user: CurrentUser,
  locale?: string
): PostHogIdentity {
  const { id, username, is_superuser, is_staff, interface_type, language } =
    user;
  return {
    distinctId: id.toString(),
    properties: {
      username,
      is_superuser,
      is_staff,
      interface_type,
      locale,
      language: language || locale,
    },
  };
}
