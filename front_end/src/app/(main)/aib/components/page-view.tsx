"use client";

import { faChartBar } from "@fortawesome/free-regular-svg-icons";
import { faInfoCircle, faTrophy } from "@fortawesome/free-solid-svg-icons";
import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { FC, useState } from "react";

import { SignupForm } from "@/components/auth/signup";
import BaseModal from "@/components/base_modal";
import Button from "@/components/ui/button";
import { useAuth } from "@/contexts/auth_context";

import { Dates, Prize } from "./cards";
import Description from "./description";
import Hero from "./hero";
import TournamentPager, { TOURNAMENT_ITEMS } from "./tournament-pager";

type Props = {
  primaryBotToken?: string | null;
};

const AiBenchmarkingTournamentPage: FC<Props> = ({ primaryBotToken }) => {
  const { user } = useAuth();
  const isUserAuthenticated = !!user;
  const [modalOpen, setModalOpen] = useState(false);
  const [tokenmodalOpen, setTokenModalOpen] = useState(false);
  const t = useTranslations();

  return (
    <div className="mx-auto h-auto w-full flex-auto items-stretch bg-gradient-to-tl from-blue-300/30 via-blue-100/30 to-blue-400/30 px-4 py-4 text-blue-700 dark:bg-blue-800 dark:from-blue-600/50 dark:via-blue-800/30 dark:to-blue-500/30 dark:text-blue-700-dark">
      <TournamentPager items={TOURNAMENT_ITEMS} />
      <div className="flex size-full flex-col items-center gap-3">
        <div className="flex w-full flex-col gap-3 md:flex-row">
          <div className="flex w-full flex-col gap-3 md:w-1/3">
            <Hero />
          </div>
          <div className="flex h-auto w-full flex-row gap-3 md:w-1/3 md:flex-col">
            <Prize />
            <Dates />
          </div>
          <div className="relative flex h-auto min-h-[8rem] w-full flex-row overflow-hidden rounded md:w-1/3 lg:h-auto">
            <Image
              src="https://cdn.metaculus.com/hires-spring.webp"
              alt=""
              fill
              priority
              sizes="100vw"
              className="size-full object-cover object-center"
              quality={100}
            />
          </div>
        </div>
        <div className="flex size-full flex-col gap-3 md:flex-row">
          {/* <div className="flex size-full grow w-full md:w-2/3 rounded bg-white p-4 dark:bg-blue-100-dark md:p-6 lg:gap-2 lg:p-8 min-[1920px]:gap-3 min-[1920px]:p-12">text</div> */}
          <Description />
          <div className="flex h-auto w-full flex-col gap-3 md:w-1/3">
            {!isUserAuthenticated && (
              <div className="flex h-auto w-full grow flex-col items-center justify-center gap-2 rounded bg-blue-800 p-8 text-white dark:bg-blue-800-dark dark:text-blue-900 lg:px-12">
                <span className="text-center text-xl uppercase tracking-wide opacity-50 min-[1920px]:text-2xl">
                  {t("FABGettingStarted")}
                </span>
                <span className="mb-2 text-center text-3xl  min-[1920px]:text-4xl">
                  {t("FABRegisterBot")}
                </span>
                <Button
                  onClick={() => setModalOpen(true)}
                  variant="secondary"
                  type="submit"
                  size="lg"
                  className="border-none"
                >
                  {t("FABCreateAccount")}
                </Button>
                <div>{t("FABRegisterBotSecondary")}</div>
              </div>
            )}
            {isUserAuthenticated && !primaryBotToken && (
              <div className="flex h-auto w-full grow flex-col items-center justify-center gap-2 rounded bg-blue-800 p-8 text-white dark:bg-blue-800-dark dark:text-blue-900 lg:px-9">
                <span className="text-center text-xl uppercase tracking-wide opacity-50 min-[1920px]:text-2xl">
                  {t("FABGettingStarted")}
                </span>
                <span className="mb-2 text-center text-3xl min-[1920px]:text-2xl">
                  {t("FABCreateBotTitle")}
                </span>
                <Button
                  variant="secondary"
                  type="submit"
                  size="lg"
                  className="border-none"
                  href="/accounts/settings/bots/#create"
                >
                  {t("createBot")}
                </Button>
                <div className="text-center">
                  {t("FABCreateBotDescription")}
                </div>
              </div>
            )}
            {isUserAuthenticated && primaryBotToken && (
              <div className="flex h-auto w-full grow flex-col items-center justify-center gap-2 rounded bg-blue-800 p-8 text-white dark:bg-blue-800-dark dark:text-blue-900 lg:px-12 min-[1920px]:gap-6">
                <span className="mb-4 text-center text-2xl min-[1920px]:text-3xl">
                  {t("FABBotRegistered")}
                </span>

                <div className="flex flex-col gap-3">
                  <Button
                    variant="secondary"
                    onClick={() => setTokenModalOpen(true)}
                    type="submit"
                    size="md"
                    className="border-none min-[1920px]:scale-150"
                  >
                    {t("FABShowToken")}
                  </Button>
                </div>
              </div>
            )}
            <div className="flex flex-col gap-3">
              <Link
                href="/notebooks/38928/bot-tournament-resources-page/"
                className="flex w-full items-center gap-4 rounded bg-white p-4 no-underline transition-all hover:bg-blue-500/40 dark:bg-blue-100-dark dark:hover:bg-blue-600/40 md:p-5 min-[1920px]:p-6"
              >
                <FontAwesomeIcon
                  icon={faInfoCircle}
                  className="text-2xl text-blue-700 dark:text-blue-700-dark md:text-3xl min-[1920px]:text-4xl"
                />
                <span className="text-lg font-medium md:text-xl min-[1920px]:text-2xl">
                  {t("FABReadMore")}
                </span>
              </Link>
              <Link
                href="/tournament/spring-aib-2026/"
                className="flex w-full items-center gap-4 rounded bg-white p-4 no-underline transition-all hover:bg-blue-500/40 dark:bg-blue-100-dark dark:hover:bg-blue-600/40 md:p-5 min-[1920px]:p-6"
              >
                <FontAwesomeIcon
                  icon={faTrophy}
                  className="text-2xl text-blue-700 dark:text-blue-700-dark md:text-3xl min-[1920px]:text-4xl"
                />
                <span className="text-lg font-medium md:text-xl min-[1920px]:text-2xl">
                  Spring 2026 Bot Tournament
                </span>
              </Link>
              <Link
                href="/futureeval/minibench"
                className="flex w-full items-center gap-4 rounded bg-white p-4 no-underline transition-all hover:bg-blue-500/40 dark:bg-blue-100-dark dark:hover:bg-blue-600/40 md:p-5 min-[1920px]:p-6"
              >
                <FontAwesomeIcon
                  icon={faChartBar}
                  className="text-2xl text-blue-700 dark:text-blue-700-dark md:text-3xl min-[1920px]:text-4xl"
                />
                <span className="text-lg font-medium md:text-xl min-[1920px]:text-2xl">
                  MiniBench Tournaments
                </span>
              </Link>
            </div>
          </div>
        </div>
        <BaseModal isOpen={modalOpen} onClose={() => setModalOpen(false)}>
          <div className="flex max-h-full max-w-xl flex-col items-center">
            <h1 className="mx-auto mt-2 text-center text-blue-800 dark:text-blue-800-dark">
              {t("registrationHeadingSite")}
            </h1>
            <p className="mx-auto whitespace-pre-wrap text-center leading-normal opacity-75">
              {t("FABCreatePopupDescription")}
            </p>
            <div className="sm:w-80 sm:pr-4">
              {/*
                The project ID to add the user to is hardcoded here - the FAB project is changed once every quarter, and it doesn't
                make sense to build infrastructure to manage the ID from the UI. When the new FAB tournament starts, we'll just change the ID here.
              */}
              <SignupForm redirectLocation="/accounts/settings/bots/#create" />
            </div>
            <div className="mt-6 text-balance px-4 text-center leading-normal text-gray-700 opacity-75 dark:text-gray-700-dark">
              {t.rich("registrationTerms", {
                terms: (chunks) => (
                  <Link target="_blank" href={"/terms-of-use/"}>
                    {chunks}
                  </Link>
                ),
                privacy: (chunks) => (
                  <Link target="_blank" href={"/privacy-policy/"}>
                    {chunks}
                  </Link>
                ),
              })}
            </div>
          </div>
        </BaseModal>
        <BaseModal
          isOpen={tokenmodalOpen}
          onClose={() => setTokenModalOpen(false)}
        >
          <div className="flex w-full flex-col items-center gap-3 p-4">
            <span className="text-center text-lg">{t("FABTokenInfo")}</span>
            <div className="flex flex-row gap-2 rounded border border-blue-500 bg-blue-400 p-2 text-base dark:border-blue-500-dark dark:bg-blue-400-dark">
              <span>{primaryBotToken}</span>
            </div>
          </div>
        </BaseModal>
      </div>
    </div>
  );
};

export default AiBenchmarkingTournamentPage;
