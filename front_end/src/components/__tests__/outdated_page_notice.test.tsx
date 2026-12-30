import { act, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { ComponentType, ReactNode } from "react";
import toast, { Toaster } from "react-hot-toast";

import messages from "../../../messages/en.json";
import {
  keepPageOnMissingChunk,
  OutdatedPageListener,
} from "../outdated_page_notice";

const originalFetch = window.fetch;

const renderWithToaster = (children: ReactNode) =>
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
      <Toaster />
    </NextIntlClientProvider>
  );

const respondWith = (headers: HeadersInit) => {
  window.fetch = (async () =>
    new Response("", { headers })) as unknown as typeof fetch;
};

beforeAll(() => {
  Object.defineProperty(globalThis, "matchMedia", {
    configurable: true,
    value: () => ({ matches: false }),
  });
});

afterEach(() => {
  act(() => toast.remove());
  window.fetch = originalFetch;
});

describe("keepPageOnMissingChunk", () => {
  it("shows the notice in place of the missing component", () => {
    const error = Object.assign(new Error(), { name: "ChunkLoadError" });
    const { default: Missing } = keepPageOnMissingChunk(error) as {
      default: ComponentType<{ onClose: () => void }>;
    };
    const onClose = jest.fn();

    renderWithToaster(
      <>
        <p>page content</p>
        <Missing onClose={onClose} />
      </>
    );

    expect(screen.getByText("page content")).toBeInTheDocument();
    expect(screen.getByText(messages.outdatedPageTitle)).toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("closes dialogs that use onCloseModal, so they can be opened again", () => {
    const error = Object.assign(new Error(), { name: "ChunkLoadError" });
    const { default: Missing } = keepPageOnMissingChunk(error) as {
      default: ComponentType<{ onCloseModal: (isOpen: boolean) => void }>;
    };
    const onCloseModal = jest.fn();

    renderWithToaster(<Missing onCloseModal={onCloseModal} />);

    expect(onCloseModal).toHaveBeenCalledTimes(1);
  });

  it("shows the text of a missing editor, so forms can't submit it unseen", () => {
    const error = Object.assign(new Error(), { name: "ChunkLoadError" });
    const { default: Missing } = keepPageOnMissingChunk(error) as {
      default: ComponentType<{ markdown: string }>;
    };

    renderWithToaster(<Missing markdown="**saved** draft" />);

    expect(screen.getByText("**saved** draft")).toBeInTheDocument();
  });

  it("rethrows other errors", () => {
    expect(() => keepPageOnMissingChunk(new Error("boom"))).toThrow("boom");
  });
});

describe("OutdatedPageListener", () => {
  it("shows the notice when a server action no longer exists", async () => {
    respondWith({ "x-nextjs-action-not-found": "1" });
    renderWithToaster(<OutdatedPageListener />);

    await act(async () => {
      await window.fetch("/");
    });

    expect(screen.getByText(messages.outdatedPageTitle)).toBeInTheDocument();
  });

  it("stays quiet for other responses", async () => {
    respondWith({});
    renderWithToaster(<OutdatedPageListener />);

    await act(async () => {
      await window.fetch("/");
    });

    expect(screen.queryByText(messages.outdatedPageTitle)).toBeNull();
  });
});
