import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, jest, mock } from "bun:test";
import { NextIntlClientProvider } from "next-intl";
import toast from "react-hot-toast";

import { CurrentBot } from "@/types/users";

import messages from "../../../../../../../../messages/en.json";

const getBotTokenAction = jest.fn();

mock.module("@/app/(main)/accounts/settings/actions", () => ({
  getBotTokenAction,
  impersonateBotAction: jest.fn(),
}));
mock.module("../update_button", () => ({ default: () => null }));

const { default: BotControls } = await import("../bot_controls");

describe("BotControls", () => {
  it("lets the user retry revealing the API key after the action throws", async () => {
    getBotTokenAction.mockRejectedValueOnce(new Error("Unexpected response"));
    getBotTokenAction.mockResolvedValueOnce({ token: "bot-token" });
    jest.spyOn(console, "error").mockImplementation(() => {});
    const toastError = jest.spyOn(toast, "error").mockReturnValue("");

    render(
      <NextIntlClientProvider locale="en" messages={messages}>
        <BotControls bot={{ id: 1 } as CurrentBot} />
      </NextIntlClientProvider>
    );
    const revealButton = screen.getByRole("button", {
      name: messages.revealApiKey,
    });

    await act(async () => revealButton.click());
    expect(toastError).toHaveBeenCalledWith(messages.unexpectedError);
    expect(revealButton).toBeEnabled();

    await act(async () => revealButton.click());
    expect(screen.getByText("bot-token")).toBeInTheDocument();
  });
});
