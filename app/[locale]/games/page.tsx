import type { Metadata } from "next";
import { locales, type Locale } from "@/i18n/config";
import gamesData from "@/data/games.json";
import { getDictionary } from "@/i18n/get-dictionary";
import { getPnpUrl } from "@/lib/downloads";
import { normalizeGames } from "@/lib/games";
import { getPublicPdfPageCount } from "@/lib/pdf-pages";
import { GamesClient } from "./games-client";

export async function generateStaticParams() {
  return locales.map((locale) => ({ locale }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  const dict = getDictionary(locale as Locale);
  return {
    title: `Games — Project 6388`,
    description: dict.meta.gamesDescription,
  };
}

export default async function GamesPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  const dict = getDictionary(locale as Locale);
  const games = normalizeGames(gamesData);
  const pnpPageCounts: Record<string, number> = {};

  for (const game of games) {
    const pageCount = getPublicPdfPageCount(getPnpUrl(game));
    if (pageCount !== null) {
      pnpPageCounts[game.code] = pageCount;
    }
  }

  return (
    <>
      <div className="games-header">
        <h1>{dict.games.title}</h1>
        <p>{dict.games.subtitle}</p>
      </div>

      <GamesClient
        games={games}
        locale={locale as Locale}
        dict={dict.games}
        pnpPageCounts={pnpPageCounts}
      />

      <div className="feedback-banner">
        <p>{dict.games.feedbackMessage}</p>
        <a
          href="https://forms.gle/XWPZAQaP4jHToci6A"
          target="_blank"
          rel="noopener noreferrer"
          className="btn btn-primary"
        >
          {dict.games.feedbackLink}
        </a>
      </div>
    </>
  );
}
