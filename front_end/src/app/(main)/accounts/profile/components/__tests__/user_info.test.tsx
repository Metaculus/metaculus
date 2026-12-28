import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, jest, mock } from "bun:test";
import { NextIntlClientProvider } from "next-intl";

import { UserProfileWithStats } from "@/types/users";

import messages from "../../../../../../../messages/en.json";

const updateProfileFormAction = jest.fn();

mock.module("@/app/(main)/accounts/actions", () => ({ LogOut: jest.fn() }));
mock.module("@/app/(main)/accounts/profile/actions", () => ({
  default: jest.fn(),
  updateProfileFormAction,
}));
mock.module("@/components/markdown_editor", () => ({ default: () => null }));

const { default: UserInfo } = await import("../user_info");

const profile = {
  id: 1,
  username: "forecaster",
  bio: "",
} as UserProfileWithStats;

describe("UserInfo", () => {
  it("disables Save while the profile is being saved", async () => {
    const save = Promise.withResolvers<null>();
    updateProfileFormAction.mockReturnValue(save.promise);

    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <UserInfo profile={profile} isCurrentUser />
      </NextIntlClientProvider>
    );
    const [editButton] = screen.getAllByRole("button", {
      name: messages.editProfile,
    });
    fireEvent.click(editButton as HTMLElement);

    const saveButton = screen.getByRole("button", {
      name: messages.saveChange,
    });
    expect(saveButton).toBeEnabled();

    await act(async () => saveButton.click());
    expect(saveButton).toBeDisabled();
    await act(async () => saveButton.click());

    await act(async () => save.resolve(null));
    expect(saveButton).toBeEnabled();
    expect(updateProfileFormAction).toHaveBeenCalledTimes(1);
  });
});
