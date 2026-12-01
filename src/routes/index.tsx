import { createFileRoute } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { createClientOnlyFn } from "@tanstack/react-start";
import { type ChangeEvent, type FormEvent, useCallback, useEffect, useRef, useState } from "react";
import {
  Home,
  ScanLine,
  ClipboardList,
  QrCode,
  Share2,
  Download,
  Copy,
  ShoppingBag,
  MapPinned,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { hasCompleteDemoIdentityMatch, matchPesticideIdentity } from "@/lib/product-matching";
import type { IdentityMatchStatus } from "@/lib/product-matching";
import { BORNEO_DEMO_REFERENCE } from "@/lib/demo-pesticide-catalogue";
import { StructuredLabelReview } from "@/components/StructuredLabelReview";
import { extractLabelFields } from "@/lib/label-extraction";
import {
  createLabelReviewValues,
  type LabelReviewFieldName,
  type LabelReviewValues,
} from "@/lib/label-review";
import type { PesticideReference } from "@/lib/product-matching";
import type { PaddleOcrResult } from "@/lib/paddle-ocr.types";
import type { ScanResponse } from "@/lib/scan-label.types";
import { canOpenFarmerReview } from "@/lib/scan-label.types";

type Lot = {
  id: string;
  grower_id: string;
  plot_id: string;
  grade: string;
  kg: number;
  price_per_kg: number;
  ready_on: string;
  name?: string;
};
type Grower = { id: string; first_name: string; village: string };
type Plot = { id: string; grower_id: string; name: string };
type Spray = {
  id: string;
  product_name: string;
  active_ingredient: string;
  verdict: string;
  sprayed_on: string;
  plot_id?: string;
};
type Language = "bn" | "en";
type ReadableScan = Extract<ScanResponse, { brand: string | null }>;
type Screen =
  "home" | "scan" | "records" | "passports" | "passport" | "create-lot" | "marketplace" | "plots";

const scanLabelLocally = createClientOnlyFn(async (image: Blob) => {
  const startedAt = performance.now();
  const scanner = await import("@/lib/paddle-ocr.client");
  return scanner.scanLabelLocally(image, startedAt);
});
const disposeLocalOcr = createClientOnlyFn(async () => {
  const scanner = await import("@/lib/paddle-ocr.client");
  return scanner.disposeLocalOcr();
});
const PADDLE_OCR_MODEL = "PP-OCRv5 mobile detection + English recognition";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "LeafLink — Every leaf has a story" },
      {
        name: "description",
        content: "Farmer-first tea traceability and recordkeeping for North Bengal.",
      },
      { name: "theme-color", content: "#0B2530" },
      { property: "og:title", content: "LeafLink — Every leaf has a story" },
      {
        property: "og:description",
        content: "Farmer-first tea traceability and recordkeeping for North Bengal.",
      },
      { property: "og:image", content: "/brand/social-preview.png" },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "twitter:image", content: "/brand/social-preview.png" },
    ],
  }),
});

export function ScanTechnicalInformation({
  result,
  language,
}: {
  result: ReadableScan;
  language: Language;
}) {
  const bengali = language === "bn";
  const missing = bengali ? "শনাক্ত করা যায়নি" : "Not detected";
  const ingredients = result.active_ingredients
    .map((ingredient) => ingredient.name.trim())
    .filter(Boolean)
    .join(", ");
  const confidence =
    Number.isFinite(result.confidence) && result.confidence > 0
      ? `${Math.round(result.confidence * 100)}%`
      : missing;
  const fields = [
    [bengali ? "পণ্যের নাম" : "Product name", result.product_name],
    [bengali ? "ব্র্যান্ড" : "Brand", result.brand],
    [bengali ? "প্রস্তুতকারক" : "Manufacturer", result.manufacturer],
    [bengali ? "সক্রিয় উপাদান" : "Active ingredient(s)", ingredients],
    [bengali ? "শক্তি / ঘনত্ব" : "Strength / concentration", result.strength],
    [bengali ? "ফর্মুলেশন" : "Formulation", result.formulation],
    [bengali ? "নিবন্ধন নম্বর" : "Registration number", result.registration_number],
    [bengali ? "স্ক্যানের আত্মবিশ্বাস" : "Scan confidence", confidence],
    [
      bengali ? "উত্তোলনের অবস্থা" : "Extraction status",
      result.extraction_status === "detected"
        ? bengali
          ? "শনাক্ত হয়েছে"
          : "Detected"
        : result.extraction_status === "uncertain"
          ? bengali
            ? "অনিশ্চিত"
            : "Uncertain"
          : bengali
            ? "অসম্পূর্ণ"
            : "Incomplete",
    ],
  ] as const;

  return (
    <details open className="mt-4 rounded border p-3 text-sm">
      <summary className="cursor-pointer font-semibold">
        {bengali ? "প্রযুক্তিগত তথ্য" : "Technical information"}
      </summary>
      <dl className="mt-3 grid gap-3 sm:grid-cols-2">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt className="font-semibold text-slate-600">{label}</dt>
            <dd className="break-words">
              {typeof value === "string" && value.trim() ? value : missing}
            </dd>
          </div>
        ))}
        {result.supporting_text.length > 0 && (
          <div className="sm:col-span-2">
            <dt className="font-semibold text-slate-600">
              {bengali ? "লেবেলের সমর্থনকারী লেখা" : "Supporting label text"}
            </dt>
            <dd className="mt-1 break-words">{result.supporting_text.join(" · ")}</dd>
          </div>
        )}
        {result.uncertainties.length > 0 && (
          <div className="sm:col-span-2" role="status">
            <dt className="font-semibold text-amber-900">
              {bengali ? "যাচাইয়ের অনিশ্চয়তা" : "Extraction uncertainties"}
            </dt>
            <dd className="mt-1 break-words">{result.uncertainties.join(" · ")}</dd>
          </div>
        )}
      </dl>
    </details>
  );
}

function Index() {
  const [lots, setLots] = useState<Lot[]>([]);
  const [growers, setGrowers] = useState<Grower[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [passportNotFound, setPassportNotFound] = useState(false);
  const [language, setLanguage] = useState<"bn" | "en">("bn");
  const [screen, setScreen] = useState<Screen>("home");
  const [growerId, setGrowerId] = useState("");
  const [sprays, setSprays] = useState<Spray[]>([]);
  const [passportLot, setPassportLot] = useState<Lot | null>(null);
  const [pendingPlot, setPendingPlot] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("leaflink-language");
    if (saved === "en" || saved === "bn") setLanguage(saved);
    setGrowerId(localStorage.getItem("leaflink-grower") ?? "");
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);

  const load = async () => {
    try {
      const [lotResult, growerResult, plotResult] = await Promise.all([
        supabase
          .from("lots")
          .select("id,grower_id,plot_id,grade,kg,price_per_kg,ready_on")
          .order("ready_on"),
        supabase.from("growers").select("id,first_name,village"),
        supabase.from("plots").select("id,grower_id,name"),
      ]);
      if (lotResult.error || growerResult.error || plotResult.error) {
        setConnectionError(true);
        setDataLoaded(true);
        return;
      }
      setLots(lotResult.data ?? []);
      setGrowers(growerResult.data ?? []);
      setPlots(plotResult.data ?? []);
      setConnectionError(false);
      setDataLoaded(true);
    } catch {
      setConnectionError(true);
      setDataLoaded(true);
    }
  };
  useEffect(() => {
    setSelectedLotId(new URLSearchParams(window.location.search).get("passport"));
    void load();
  }, []);
  useEffect(() => {
    if (!selectedLotId || !dataLoaded) return;
    const lot = lots.find((item) => item.id === selectedLotId);
    if (lot) {
      setPassportNotFound(false);
      setPassportLot(lot);
      setScreen("passport");
      return;
    }
    setPassportNotFound(true);
    setScreen("passport");
  }, [dataLoaded, lots, selectedLotId]);
  useEffect(() => {
    if (!growerId && growers.length) {
      setGrowerId(growers[0]!.id);
      localStorage.setItem("leaflink-grower", growers[0]!.id);
    }
  }, [growers, growerId]);
  const refreshSprays = useCallback(async () => {
    if (!growerId) return;
    try {
      const { data, error } = await supabase
        .from("sprays")
        .select("id,product_name,active_ingredient,verdict,sprayed_on,plot_id")
        .eq("grower_id", growerId)
        .order("sprayed_on", { ascending: false });
      if (error) {
        setConnectionError(true);
        return;
      }
      setSprays((data ?? []) as Spray[]);
    } catch {
      setConnectionError(true);
    }
  }, [growerId]);
  useEffect(() => {
    void refreshSprays();
  }, [refreshSprays]);

  return (
    <FarmerExperience
      language={language}
      setLanguage={(v) => {
        setLanguage(v);
        localStorage.setItem("leaflink-language", v);
      }}
      screen={screen}
      setScreen={(next) => {
        setScreen(next);
        if (next === "passport") setPassportNotFound(false);
        if (next !== "passport") {
          setSelectedLotId(null);
          setPassportNotFound(false);
          if (window.location.search.includes("passport=")) history.pushState({}, "", "/");
        }
      }}
      connectionError={connectionError}
      growers={growers}
      plots={plots}
      lots={lots}
      sprays={sprays}
      growerId={growerId}
      setGrowerId={(v) => {
        setGrowerId(v);
        localStorage.setItem("leaflink-grower", v);
      }}
      refresh={async () => {
        await load();
        await refreshSprays();
      }}
      passportLot={passportLot}
      setPassportLot={setPassportLot}
      passportNotFound={passportNotFound}
      pendingPlot={pendingPlot}
      setPendingPlot={setPendingPlot}
    />
  );
}

function FarmerExperience(props: {
  language: "bn" | "en";
  setLanguage: (v: "bn" | "en") => void;
  screen: Screen;
  setScreen: (v: Screen) => void;
  connectionError: boolean;
  growers: Grower[];
  plots: Plot[];
  lots: Lot[];
  sprays: Spray[];
  growerId: string;
  setGrowerId: (v: string) => void;
  refresh: () => Promise<void>;
  passportLot: Lot | null;
  setPassportLot: (v: Lot | null) => void;
  passportNotFound: boolean;
  pendingPlot: string;
  setPendingPlot: (v: string) => void;
}) {
  const {
    language: lang,
    setLanguage,
    screen,
    setScreen,
    connectionError,
    growers,
    plots,
    lots,
    sprays,
    growerId,
    setGrowerId,
    refresh,
    passportLot,
    setPassportLot,
    passportNotFound,
    pendingPlot,
    setPendingPlot,
  } = props;
  const bn = lang === "bn";
  const tr = bn
    ? {
        home: "হোম",
        scan: "স্ক্যান",
        records: "রেকর্ড",
        passport: "পাসপোর্ট",
        marketplace: "চায়ের বাজার",
        plots: "আমার জমি",
        hello: "নমস্কার",
        hero: "কীটনাশক স্ক্যান করুন",
        sub: "ছবি তুলুন। আমরা লেবেল পড়ব।",
        open: "স্ক্যান খুলুন",
        recent: "সাম্প্রতিক স্প্রে রেকর্ড",
        view: "পাসপোর্ট দেখুন",
        no: "কোনো রেকর্ড নেই",
        saved: "রেকর্ড সংরক্ষিত",
        share: "শেয়ার",
        copy: "লিংক কপি",
        download: "QR ডাউনলোড",
        history: "এই জমির স্প্রে রেকর্ড",
        disclaimer: "এগুলি চাষির দেওয়া রেকর্ড, পরীক্ষাগারের পরীক্ষা বা নিরাপত্তার নিশ্চয়তা নয়।",
      }
    : {
        home: "Home",
        scan: "Scan",
        records: "My Records",
        passport: "My Passport",
        marketplace: "Marketplace",
        plots: "My Plots",
        hello: "Hello",
        hero: "Scan your pesticide bottle",
        sub: "Take a photo. We will read the label.",
        open: "Open scanner",
        recent: "Recent spray records",
        view: "View passport",
        no: "No records yet",
        saved: "Record saved",
        share: "Share",
        copy: "Copy link",
        download: "Download QR",
        history: "Recorded spray history for this plot",
        disclaimer:
          "Grower submitted records and database matches, not lab residue tests or safety guarantees.",
      };
  const grower = growers.find((g) => g.id === growerId);
  const ownLots = lots.filter((l) => l.grower_id === growerId);
  const open = (lot: Lot) => {
    setPassportLot(lot);
    setScreen("passport");
    history.pushState({}, "", `/?passport=${lot.id}`);
  };
  const currentLot = passportLot;
  return (
    <main className="min-h-screen bg-[#F4F7F3] pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-[#0B2530]">
      <header className="mx-auto flex max-w-xl items-center justify-between gap-2 border-b border-[#23735B]/15 bg-[#F4F7F3] px-4 py-3">
        <div className="min-w-0">
          <img
            src="/brand/leaflink-logo-primary.png"
            alt={bn ? "পাতা-লিংক LeafLink" : "LeafLink"}
            className="h-10 max-w-[190px] object-contain object-left"
          />
          <p className="text-xs text-[#23735B]">
            {bn
              ? "প্রতিটি পাতার গল্প আছে। এখন তার একটি নথি আছে।"
              : "Every leaf has a story. Now it has a record."}
          </p>
        </div>
        <button
          className="min-h-12 rounded-full border px-4"
          onClick={() => setLanguage(bn ? "en" : "bn")}
        >
          {bn ? "English" : "বাংলা"}
        </button>
      </header>
      <div className="mx-auto flex max-w-xl justify-end gap-2 px-4 pt-2">
        <button
          className="min-h-12 rounded-full border border-[#23735B]/30 px-3 text-sm"
          onClick={() => setScreen("marketplace")}
        >
          <ShoppingBag size={16} className="mr-1 inline" />
          {tr.marketplace}
        </button>
        <button
          className="min-h-12 rounded-full border border-[#23735B]/30 px-3 text-sm"
          onClick={() => setScreen("plots")}
        >
          <MapPinned size={16} className="mr-1 inline" />
          {tr.plots}
        </button>
      </div>
      {screen === "home" && (
        <div className="mx-auto max-w-xl px-4 py-5">
          {connectionError && (
            <p
              role="alert"
              className="mb-4 border border-destructive bg-destructive/10 p-3 text-destructive"
            >
              {lang === "bn"
                ? "LeafLink-এর ডেটার সঙ্গে সংযোগ করা যায়নি। সংযোগ পরীক্ষা করে পৃষ্ঠাটি রিফ্রেশ করুন।"
                : "Could not connect to LeafLink data. Check your connection and refresh the page."}
            </p>
          )}
          <p className="text-xl">
            {tr.hello}, {grower?.first_name ?? "Grower"}
          </p>
          <select
            className="min-h-12 bg-transparent font-semibold"
            value={growerId}
            onChange={(e) => setGrowerId(e.target.value)}
          >
            {growers.map((g) => (
              <option key={g.id} value={g.id}>
                {g.first_name} · {g.village}
              </option>
            ))}
          </select>
          <button
            onClick={() => setScreen("scan")}
            className="mt-5 flex min-h-60 w-full flex-col justify-between rounded-3xl bg-[#0B2530] p-6 text-left text-white shadow-lg"
          >
            <ScanLine size={40} className="text-[#E9A957]" />
            <span>
              <span className="block text-3xl font-bold">{tr.hero}</span>
              <span className="mt-2 block text-lg">{tr.sub}</span>
            </span>
            <span className="rounded-xl bg-[#E9A957] p-4 text-center text-lg font-bold text-[#0B2530]">
              {tr.open}
            </span>
          </button>
          <section className="mt-5 rounded-2xl bg-white p-4">
            <h2 className="text-xl font-bold">{tr.passport}</h2>
            {ownLots[0] ? (
              <div className="mt-3 flex items-center gap-4">
                <QRCodeSVG
                  value={`${location.origin}/?passport=${ownLots[0].id}`}
                  size={72}
                  includeMargin
                />
                <button className="min-h-12 underline" onClick={() => open(ownLots[0]!)}>
                  {tr.view} · {ownLots[0].grade}
                </button>
              </div>
            ) : (
              <p>{tr.no}</p>
            )}
          </section>
          <h2 className="mt-5 text-xl font-bold">{tr.recent}</h2>
          {sprays.slice(0, 3).map((s) => (
            <SprayItem key={s.id} spray={s} plots={plots} language={lang} />
          ))}
        </div>
      )}
      {screen === "scan" && (
        <GrowerDiary
          growers={growers}
          plots={plots}
          onChanged={refresh}
          language={lang}
          growerId={growerId}
          onSaved={async (plotId) => {
            const lot = ownLots.find((l) => l.plot_id === plotId);
            await refresh();
            if (lot) open(lot);
            else {
              setPendingPlot(plotId);
              setScreen("create-lot");
            }
          }}
        />
      )}
      {screen === "records" && (
        <section className="mx-auto max-w-xl px-4 py-5">
          <h1 className="text-2xl font-bold">{tr.records}</h1>
          {sprays.map((s) => (
            <SprayItem key={s.id} spray={s} plots={plots} language={lang} />
          ))}
          {!sprays.length && tr.no}
        </section>
      )}
      {screen === "marketplace" && (
        <section className="mx-auto max-w-xl px-4 py-5">
          <h1 className="text-2xl font-bold">{tr.marketplace}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {bn
              ? "ডেমো চায়ের লট; পাসপোর্ট খুলে বিক্রেতার সঙ্গে যোগাযোগ করুন।"
              : "Demo tea lots. Open a passport to enquire with the grower."}
          </p>
          {lots.length ? (
            <div className="mt-4 grid gap-3">
              {lots.map((lot) => (
                <LotCard
                  key={lot.id}
                  lot={lot}
                  grower={growers.find((item) => item.id === lot.grower_id)}
                  plot={plots.find((item) => item.id === lot.plot_id)}
                  language={lang}
                  onSelect={(id) => {
                    const selected = lots.find((item) => item.id === id);
                    if (selected) open(selected);
                  }}
                />
              ))}
            </div>
          ) : (
            <p className="mt-4 rounded-xl bg-white p-4">
              {connectionError
                ? bn
                  ? "ডেটা লোড করা যায়নি।"
                  : "Marketplace data could not be loaded."
                : bn
                  ? "এখন কোনো লট নেই।"
                  : "No lots are available yet."}
            </p>
          )}
        </section>
      )}
      {screen === "plots" && (
        <section className="mx-auto max-w-xl px-4 py-5">
          <h1 className="text-2xl font-bold">{tr.plots}</h1>
          <p className="mt-2 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm">
            {bn
              ? "বর্তমান ডেটাবেস অনুমতিতে জমির তথ্য দেখা যায়; জমি যোগ বা সম্পাদনার অনুমতি নেই।"
              : "The current database permissions allow viewing plots only; adding or editing plots is unavailable."}
          </p>
          {plots
            .filter((plot) => plot.grower_id === growerId)
            .map((plot) => (
              <article key={plot.id} className="mt-3 rounded-xl bg-white p-4">
                <h2 className="font-bold">{plot.name}</h2>
                <p className="mt-1 text-sm text-slate-600">
                  {bn ? "স্প্রে রেকর্ড" : "Spray records"}:{" "}
                  {sprays.filter((spray) => spray.plot_id === plot.id).length} ·{" "}
                  {bn ? "চায়ের লট" : "Tea lots"}:{" "}
                  {ownLots.filter((lot) => lot.plot_id === plot.id).length}
                </p>
              </article>
            ))}
        </section>
      )}
      {screen === "passports" && (
        <section className="mx-auto max-w-xl px-4 py-5">
          <h1 className="text-2xl font-bold">{tr.passport}</h1>
          {ownLots.map((l) => (
            <article key={l.id} className="mt-3 rounded-xl bg-white p-4">
              <div className="flex items-center gap-3">
                <span id={`passport-qr-${l.id}`}>
                  <QRCodeSVG
                    value={`${location.origin}/?passport=${l.id}`}
                    size={72}
                    includeMargin
                  />
                </span>
                <b>
                  {l.grade} · {plots.find((p) => p.id === l.plot_id)?.name}
                </b>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <button onClick={() => open(l)} className="min-h-12 underline">
                  {tr.view}
                </button>
                <button
                  onClick={() => void shareLink(l.id, tr.share)}
                  className="min-h-12 rounded border px-3"
                >
                  {tr.share}
                </button>
                <button
                  onClick={() => void copyLink(l.id)}
                  className="min-h-12 rounded border px-3"
                >
                  {tr.copy}
                </button>
                <button onClick={() => void saveQr(l.id)} className="min-h-12 rounded border px-3">
                  {tr.download}
                </button>
              </div>
            </article>
          ))}
        </section>
      )}
      {screen === "create-lot" && (
        <form
          className="mx-auto max-w-xl p-5"
          onSubmit={async (e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            const { data, error } = await supabase
              .from("lots")
              .insert({
                grower_id: growerId,
                plot_id: pendingPlot,
                grade: String(f.get("grade")),
                kg: Number(f.get("kg")),
                price_per_kg: Number(f.get("price_per_kg")),
                ready_on: String(f.get("ready_on")),
              })
              .select("id,grower_id,plot_id,grade,kg,price_per_kg,ready_on")
              .single();
            if (error || !data) {
              alert(
                bn
                  ? "লট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"
                  : `Lot could not be saved: ${error?.message ?? "No row returned."}`,
              );
              return;
            }
            await refresh();
            open(data as Lot);
          }}
        >
          <h2 className="text-xl font-bold">{bn ? "নতুন লট" : "Create passport lot"}</h2>
          <input
            required
            name="grade"
            placeholder={bn ? "লটের নাম" : "Lot name / ID"}
            className="mt-3 min-h-12 w-full rounded border p-3"
          />
          <input
            required
            name="ready_on"
            type="date"
            className="mt-3 min-h-12 w-full rounded border p-3"
          />
          <input
            name="kg"
            type="number"
            min="1"
            required
            placeholder={bn ? "পরিমাণ (কেজি)" : "Quantity (kg)"}
            className="mt-3 min-h-12 w-full rounded border p-3"
          />
          <input
            required
            name="price_per_kg"
            type="number"
            min="0.01"
            step="0.01"
            placeholder={bn ? "প্রতি কেজির দাম" : "Price per kg"}
            className="mt-3 min-h-12 w-full rounded border p-3"
          />
          <button className="mt-3 min-h-12 rounded bg-[#0B2530] px-5 text-white">
            {bn ? "সংরক্ষণ" : "Save"}
          </button>
        </form>
      )}
      {screen === "passport" && passportNotFound && (
        <section role="alert" className="mx-auto max-w-xl px-4 py-10">
          <h1 className="text-xl font-bold">{bn ? "পাসপোর্ট পাওয়া যায়নি" : "Passport not found"}</h1>
          <p className="mt-2">
            {bn
              ? "এই লিংকের লটটি পাওয়া যায়নি বা ডেটা লোড করা যায়নি।"
              : "The lot for this link was not found, or its data could not be loaded."}
          </p>
          <button className="mt-4 min-h-12 underline" onClick={() => setScreen("home")}>
            {bn ? "হোমে ফিরুন" : "Return home"}
          </button>
        </section>
      )}
      {screen === "passport" && currentLot && (
        <Passport
          lot={currentLot}
          grower={grower}
          plot={plots.find((p) => p.id === currentLot.plot_id)}
          onClose={() => setScreen("passports")}
          language={lang}
        />
      )}
      <nav className="fixed inset-x-0 bottom-0 z-50 flex border-t bg-white/95 pb-[env(safe-area-inset-bottom)] shadow-lg md:left-1/2 md:max-w-xl md:-translate-x-1/2">
        {(["home", "scan", "records", "passports"] as const).map((id, i) => {
          const Icon = [Home, ScanLine, ClipboardList, QrCode][i]!;
          const label = [tr.home, tr.scan, tr.records, tr.passport][i]!;
          return (
            <button key={id} onClick={() => setScreen(id)} className="min-h-14 w-1/4 px-1 text-xs">
              <Icon size={19} className="mx-auto" />
              {label}
            </button>
          );
        })}
      </nav>
    </main>
  );
}

function SprayItem({
  spray,
  plots,
  language,
}: {
  spray: Spray;
  plots: Plot[];
  language: "bn" | "en";
}) {
  return (
    <article className="mt-2 rounded-xl bg-white p-4">
      <b>{spray.product_name}</b>
      <p>
        {spray.sprayed_on} · {plots.find((p) => p.id === spray.plot_id)?.name}
      </p>
      <span className="text-amber-800">{language === "bn" ? "যাচাই প্রয়োজন" : "CHECK NEEDED"}</span>
    </article>
  );
}
async function copyLink(id: string) {
  await navigator.clipboard.writeText(`${location.origin}/?passport=${id}`);
}
async function shareLink(id: string, label: string) {
  const url = `${location.origin}/?passport=${id}`;
  if (navigator.share) await navigator.share({ title: "LeafLink passport", url });
  else await copyLink(id);
}
async function saveQr(id: string) {
  const svg = document.querySelector(`#passport-qr-${CSS.escape(id)} svg`) as SVGSVGElement | null;
  if (!svg) return;
  const svgText = new XMLSerializer().serializeToString(svg);
  const svgBlob = new Blob([svgText], { type: "image/svg+xml;charset=utf-8" });
  const url = URL.createObjectURL(svgBlob);
  try {
    const image = new Image();
    image.src = url;
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error("QR image could not be rendered."));
    });
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 512;
    const context = canvas.getContext("2d");
    if (!context) throw new Error("Canvas is unavailable.");
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!png) throw new Error("QR PNG could not be created.");
    const pngUrl = URL.createObjectURL(png);
    const anchor = document.createElement("a");
    anchor.href = pngUrl;
    anchor.download = `leaflink-${id}.png`;
    anchor.click();
    URL.revokeObjectURL(pngUrl);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function LotCard({
  lot,
  grower,
  plot,
  language,
  onSelect,
}: {
  lot: Lot;
  grower?: Grower | undefined;
  plot?: Plot | undefined;
  language: "bn" | "en";
  onSelect: (id: string) => void;
}) {
  const bn = language === "bn";
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex justify-between">
        <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-800">
          {lot.grade}
        </span>
        <span className="text-sm text-slate-500">
          {bn ? "প্রস্তুত" : "Ready"} {lot.ready_on}
        </span>
      </div>
      <h3 className="mt-4 text-2xl font-semibold">{lot.kg} kg</h3>
      <p className="mt-1 text-slate-600">
        ₹{lot.price_per_kg}/kg · {plot?.name ?? (bn ? "জমি" : "Plot")}
      </p>
      <p className="mt-4 text-sm text-slate-500">
        {grower?.first_name ?? (bn ? "চাষি" : "Grower")}, {grower?.village ?? "North Bengal"}
      </p>
      <button
        onClick={() => onSelect(lot.id)}
        className="mt-5 w-full rounded bg-[#174d3b] px-3 py-2 font-medium text-white"
      >
        {bn ? "লিফ পাসপোর্ট দেখুন" : "View Leaf Passport"}
      </button>
    </article>
  );
}

function Passport({
  lot,
  grower,
  plot,
  onClose,
  onSubmitted,
  language = "en",
}: {
  lot: Lot;
  grower?: Grower | undefined;
  plot?: Plot | undefined;
  onClose: () => void;
  onSubmitted?: () => void;
  language?: "bn" | "en";
}) {
  const [sprays, setSprays] = useState<Spray[]>([]);
  const [sent, setSent] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [historyError, setHistoryError] = useState(false);
  const bn = language === "bn";
  useEffect(() => {
    void supabase
      .from("sprays")
      .select("id,product_name,active_ingredient,verdict,sprayed_on")
      .eq("plot_id", lot.plot_id)
      .order("sprayed_on", { ascending: false })
      .then(({ data, error }) => {
        setHistoryError(Boolean(error));
        setSprays(data ?? []);
      });
  }, [lot.plot_id]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    setSubmitError("");
    const { error } = await supabase.from("enquiries").insert({
      lot_id: lot.id,
      buyer_name: String(form.get("buyer_name")),
      company: String(form.get("company")) || null,
      phone: String(form.get("phone")),
      kg: Number(form.get("kg")),
      message: String(form.get("message")),
    });
    if (error) {
      setSubmitError(
        bn
          ? "অনুরোধ সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।"
          : "The enquiry could not be saved. Please try again.",
      );
      return;
    }
    setSent(true);
    formElement.reset();
    onSubmitted?.();
  };
  const url = `${window.location.origin}/?passport=${lot.id}`;
  return (
    <section id="passport" className="border-y border-emerald-900/10 bg-emerald-50 px-5 py-10">
      <div className="mx-auto grid max-w-6xl gap-7 lg:grid-cols-[1.2fr_.8fr]">
        <article className="rounded-xl bg-white p-6 shadow-sm">
          <div className="flex justify-between gap-4">
            <div>
              <img
                src="/brand/leaflink-logo-primary.png"
                alt={bn ? "পাতা-লিংক LeafLink" : "LeafLink"}
                className="mb-3 h-8 max-w-[150px] object-contain object-left"
              />
              <p className="text-sm font-bold tracking-widest text-emerald-800">LEAF PASSPORT</p>
              <h2 className="mt-1 text-3xl font-semibold">
                {lot.grade} · {lot.kg} kg
              </h2>
              <p className="mt-2 text-slate-600">
                {grower?.first_name}, {grower?.village} · {plot?.name}
              </p>
            </div>
            <span id={`passport-qr-${lot.id}`}>
              <QRCodeSVG value={url} size={92} includeMargin />
            </span>
          </div>
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>{bn ? "রেকর্ডের অবস্থা: যাচাই প্রয়োজন।" : "Record status: CHECK NEEDED."}</strong>{" "}
            {bn ? (
              "তথ্যভান্ডারটি অসম্পূর্ণ ও অযাচাইকৃত। পাসপোর্ট ইতিহাস নথিভুক্ত করে; এটি নিরাপত্তা বা কীটনাশকমুক্ত থাকার নিশ্চয়তা নয়।"
            ) : (
              <>
                This candidate dataset is incomplete and unverified. A passport records history; it
                does not certify safety or pesticide-free status.
              </>
            )}
          </div>
          <h3 className="mt-6 font-semibold">
            {language === "bn"
              ? "এই জমির নথিভুক্ত স্প্রে ইতিহাস"
              : "Recorded spray history for this plot"}
          </h3>
          <p className="mt-2 text-xs text-slate-600">
            {language === "bn"
              ? "চাষির দেওয়া রেকর্ড; পরীক্ষাগারের পরীক্ষা বা নিরাপত্তার নিশ্চয়তা নয়।"
              : "These are grower-submitted records and database matches, not laboratory residue tests or guarantees of pesticide safety."}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              className="min-h-12 rounded border px-3"
              onClick={() => void shareLink(lot.id, "Share")}
            >
              {bn ? "শেয়ার" : "Share"}
            </button>
            <button className="min-h-12 rounded border px-3" onClick={() => void copyLink(lot.id)}>
              {bn ? "লিংক কপি" : "Copy link"}
            </button>
            <button className="min-h-12 rounded border px-3" onClick={() => void saveQr(lot.id)}>
              {bn ? "QR ডাউনলোড" : "Download QR"}
            </button>
          </div>
          {historyError && (
            <p role="alert" className="mt-3 text-sm text-red-800">
              {bn ? "স্প্রে ইতিহাস লোড করা যায়নি।" : "Spray history could not be loaded."}
            </p>
          )}
          <ul className="mt-2 divide-y text-sm">
            {sprays.length ? (
              sprays.map((s) => (
                <li key={s.id} className="py-2">
                  <strong>{s.sprayed_on}</strong> · {s.product_name} · {s.active_ingredient}{" "}
                  <span className="text-amber-800">
                    ({language === "bn" ? "যাচাই প্রয়োজন" : "CHECK NEEDED"})
                  </span>
                </li>
              ))
            ) : (
              <li className="py-2 text-slate-500">
                {bn ? "এই জমির কোনো স্প্রে রেকর্ড নেই।" : "No spray records listed for this plot."}
              </li>
            )}
          </ul>
          <button onClick={onClose} className="mt-6 text-sm font-medium text-emerald-800">
            {bn ? "পাসপোর্ট বন্ধ করুন" : "Close passport"}
          </button>
        </article>
        <form onSubmit={submit} className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-bold text-emerald-800">
            {bn ? "ক্রেতার অনুরোধ" : "BUYER ENQUIRY"}
          </p>
          <h3 className="mt-1 text-2xl font-semibold">
            {bn ? "এই লট সম্পর্কে জিজ্ঞাসা করুন" : "Ask about this lot"}
          </h3>
          {sent && (
            <p className="mt-3 rounded bg-emerald-50 p-3 text-sm">
              {bn
                ? "অনুরোধ সংরক্ষিত হয়েছে। চাষি ব্যক্তিগতভাবে এটি দেখতে পারবেন।"
                : "Enquiry saved. The grower can review it privately."}
            </p>
          )}
          {submitError && (
            <p role="alert" className="mt-3 rounded bg-red-50 p-3 text-sm text-red-800">
              {submitError}
            </p>
          )}
          <div className="mt-4 grid gap-3">
            <input
              required
              name="buyer_name"
              minLength={2}
              placeholder={bn ? "আপনার নাম" : "Your name"}
              className="rounded border p-2"
            />
            <input
              name="company"
              placeholder={bn ? "প্রতিষ্ঠান (ঐচ্ছিক)" : "Company (optional)"}
              className="rounded border p-2"
            />
            <input
              required
              name="phone"
              minLength={7}
              placeholder={bn ? "ফোন নম্বর" : "Phone number"}
              className="rounded border p-2"
            />
            <input
              required
              name="kg"
              type="number"
              min="1"
              max={lot.kg}
              placeholder={bn ? "পরিমাণ (কেজি)" : "Quantity (kg)"}
              className="rounded border p-2"
            />
            <textarea
              required
              name="message"
              minLength={5}
              maxLength={1200}
              placeholder={bn ? "বার্তা" : "Message"}
              className="min-h-24 rounded border p-2"
            />
            <button className="min-h-12 rounded bg-[#23735B] px-3 py-2 font-medium text-white">
              {bn ? "অনুরোধ পাঠান" : "Send enquiry"}
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            {bn
              ? "ক্রেতার ফোন নম্বর পাবলিক পাসপোর্টে দেখানো হয় না।"
              : "Buyer phone numbers are never shown on public passports."}
          </p>
        </form>
      </div>
    </section>
  );
}

function GrowerDiary({
  growers,
  plots,
  onChanged,
  language = "en",
  growerId: initialGrowerId = "",
  onSaved,
}: {
  growers: Grower[];
  plots: Plot[];
  onChanged: () => Promise<void>;
  language?: "bn" | "en";
  growerId?: string;
  onSaved?: (plotId: string) => Promise<void>;
}) {
  const [growerId, setGrowerId] = useState(initialGrowerId);
  const [plotId, setPlotId] = useState("");
  const [scanState, setScanState] = useState<
    "ready" | "reading" | "failed" | "result" | "confirmed" | "saved"
  >("ready");
  const [result, setResult] = useState<ReadableScan | null>(null);
  const [message, setMessage] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [localOcrState, setLocalOcrState] = useState<"idle" | "reading" | "complete" | "failed">(
    "idle",
  );
  const [localOcrResult, setLocalOcrResult] = useState<PaddleOcrResult | null>(null);
  const [localOcrError, setLocalOcrError] = useState("");
  const [pesticideReferences, setPesticideReferences] = useState<PesticideReference[]>([]);
  const [referenceLookupState, setReferenceLookupState] = useState<
    "idle" | "loading" | "loaded" | "failed"
  >("idle");
  const [localReviewValues, setLocalReviewValues] = useState<LabelReviewValues | null>(null);
  const [localReviewEditedFields, setLocalReviewEditedFields] = useState<LabelReviewFieldName[]>(
    [],
  );
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const today = new Date().toISOString().slice(0, 10);
  const showOcrTestFixtures =
    typeof window !== "undefined" &&
    (import.meta.env.DEV || new URLSearchParams(window.location.search).get("ocrTest") === "1");
  const copy =
    language === "bn"
      ? {
          heading: "কীটনাশকের বোতলের লেবেল স্ক্যান করুন",
          support: "লেবেলের একটি পরিষ্কার ছবি তুলুন। আমরা এটি পড়ে দেব।",
          scan: "কীটনাশক স্ক্যান করুন",
          reading: "লেবেলটি পড়া হচ্ছে...",
          failed: "আমরা এই লেবেলটি পড়তে পারিনি।",
          help: "সাহায্য নিন",
          check: "আরও যাচাই করা প্রয়োজন।",
          found: "আমরা এই পণ্যটি পেয়েছি:",
          question: "এটি কি আপনার স্ক্যান করা বোতল?",
          yes: "হ্যাঁ, এটি আমার বোতল",
          no: "না, আবার স্ক্যান করুন",
          saved: "আপনার ব্যবহারের তথ্য সংরক্ষণ হয়েছে।",
          plot: "জমি নির্বাচন করুন",
          grower: "চাষি নির্বাচন করুন",
          date: "স্প্রে করার তারিখ",
          save: "ব্যবহারের তথ্য সংরক্ষণ করুন",
          localOcr: "নিশ্চিত করে এই ফোনে পড়ুন (পরীক্ষামূলক)",
          localReading: "এই ফোনেই লেবেল পড়া হচ্ছে…",
          providerFallback: "Gemini/Groq fallback (compressed photo সার্ভারে যাবে)",
          localNote: "এটি শুধু লেখা পড়ে; পণ্য অনুমোদন বা নিরাপত্তা যাচাই করে না।",
          localUnavailable: "ফোনে OCR চালানো যায়নি। আবার চেষ্টা করুন বা পুরনো স্ক্যান সেবা বেছে নিন।",
          localTimeout: "ফোনে লেবেল পড়তে বেশি সময় লাগছে। আবার চেষ্টা করুন বা সার্ভার স্ক্যান বেছে নিন।",
          ocrText: "ছবি থেকে পড়া লেখা",
          ocrConfidence: "গড় OCR আত্মবিশ্বাস",
          modelSize: "মডেল ডাউনলোড",
          coldStart: "প্রথম চালুর সময়",
          scanTime: "স্ক্যানের সময়",
          memory: "ব্রাউজার মেমরি",
          backend: "চালানোর পদ্ধতি",
          noText: "কোনো লেখা শনাক্ত হয়নি। পরিষ্কার ছবি তুলুন।",
        }
      : {
          heading: "Scan your pesticide bottle",
          support: "Take a clear photo of the label. We will read it for you.",
          scan: "Scan pesticide",
          reading: "Reading your bottle...",
          failed: "We could not read this label.",
          help: "Ask for help",
          check: "Please check this product.",
          found: "We found this product:",
          question: "Is this the bottle you scanned?",
          yes: "Yes, this is my bottle",
          no: "No, scan again",
          saved: "Your spray record has been saved.",
          plot: "Select plot",
          grower: "Select grower",
          date: "Spray date",
          save: "Save spray record",
          localOcr: "Confirm & read on this device (experimental)",
          localReading: "Reading the label on this device…",
          providerFallback: "Use Gemini/Groq fallback (sends compressed photo to server)",
          localNote: "This only transcribes text; it does not check product approval or safety.",
          localUnavailable:
            "On-device OCR could not run. Retry or choose the existing scan service.",
          localTimeout:
            "On-device label reading took too long. Retry or use the server scan option.",
          ocrText: "Text read from image",
          ocrConfidence: "Average OCR confidence",
          modelSize: "Model download",
          coldStart: "First initialization",
          scanTime: "Scan time",
          memory: "Browser memory",
          backend: "Runtime",
          noText: "No text was detected. Take a clearer photo.",
        };
  const resetScan = () => {
    stopCamera();
    setScanState("ready");
    setResult(null);
    setMessage("");
    setCapturedFile(null);
    setLocalOcrState("idle");
    setLocalOcrResult(null);
    setLocalOcrError("");
    setPesticideReferences([]);
    setReferenceLookupState("idle");
    setLocalReviewValues(null);
    setLocalReviewEditedFields([]);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
  };
  const loadPesticideReferences = async () => {
    setReferenceLookupState("loading");
    const { data, error } = await supabase
      .from("approved_pesticides")
      .select(
        "id,active_ingredient,formulation,strength,is_combination,waiting_period_days,source_page,is_demo",
      );
    if (error) {
      setPesticideReferences([]);
      setReferenceLookupState("failed");
      return;
    }
    setPesticideReferences([...(data ?? []), BORNEO_DEMO_REFERENCE]);
    setReferenceLookupState("loaded");
  };
  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      void disposeLocalOcr();
    },
    [],
  );
  const openCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        language === "bn"
          ? "এই ব্রাউজারে ক্যামেরা চালু করা যাচ্ছে না। গ্যালারি থেকে ছবি বেছে নিন।"
          : "Camera is unavailable in this browser. Choose a photo from your gallery.",
      );
      return;
    }
    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
      }
      streamRef.current = stream;
      setCameraOpen(true);
      requestAnimationFrame(() => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
    } catch (error) {
      const denied =
        error instanceof DOMException &&
        (error.name === "NotAllowedError" || error.name === "PermissionDeniedError");
      setCameraError(
        language === "bn"
          ? denied
            ? "ক্যামেরার অনুমতি দেওয়া হয়নি। ব্রাউজারের অনুমতি চালু করুন অথবা গ্যালারি থেকে ছবি বেছে নিন।"
            : "ক্যামেরা চালু করা যায়নি। আবার চেষ্টা করুন অথবা গ্যালারি থেকে ছবি বেছে নিন।"
          : denied
            ? "Camera permission was denied. Allow camera access in your browser or choose a gallery photo."
            : "Could not open the camera. Try again or choose a gallery photo.",
      );
    }
  };
  const capturePhoto = async () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const scale = Math.min(1, 800 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    canvas.getContext("2d")?.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (!blob) {
      setCameraError(
        language === "bn"
          ? "ছবি তোলা যায়নি। আবার চেষ্টা করুন।"
          : "Could not capture the photo. Please try again.",
      );
      return;
    }
    setCapturedFile(new File([blob], "pesticide-label.jpg", { type: "image/jpeg" }));
    setPhotoUrl(URL.createObjectURL(blob));
    stopCamera();
  };
  const confirmPhoto = async () => {
    if (!capturedFile) return;
    await processLocalImage(capturedFile);
  };
  const processLocalImage = async (source: File) => {
    setLocalOcrState("reading");
    setLocalOcrResult(null);
    setLocalOcrError("");
    try {
      const image = await compressImage(source);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(image));
      let timeoutId: ReturnType<typeof setTimeout> | undefined;
      const result = await Promise.race([
        scanLabelLocally(image),
        new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            const timeout = new Error("Local OCR timed out.");
            timeout.name = "TimeoutError";
            reject(timeout);
          }, 60_000);
        }),
      ]).finally(() => {
        if (timeoutId) clearTimeout(timeoutId);
      });
      setLocalOcrResult(result);
      setLocalReviewValues(createLabelReviewValues(extractLabelFields(result.lines)));
      setLocalReviewEditedFields([]);
      setLocalOcrState("complete");
      void loadPesticideReferences();
    } catch (error) {
      console.error(
        "Local PaddleOCR failed",
        error instanceof Error ? error.name : "Unknown error",
      );
      setLocalOcrError(
        error instanceof Error && error.name === "TimeoutError"
          ? copy.localTimeout
          : copy.localUnavailable,
      );
      setLocalOcrState("failed");
    }
  };
  const processImage = async (source: File) => {
    setCameraError("");
    setScanState("reading");
    try {
      const image = await compressImage(source);
      if (photoUrl) URL.revokeObjectURL(photoUrl);
      setPhotoUrl(URL.createObjectURL(image));
      const form = new FormData();
      form.append("label", image, "pesticide-label.jpg");
      const response = await fetch("/api/scan-label", { method: "POST", body: form });
      const payload = (await response.json()) as ScanResponse;
      if (!response.ok || "error" in payload) {
        const errors: Record<string, [string, string]> = {
          scanner_not_configured: [
            "স্ক্যানার এখনো চালু করা হয়নি।",
            "Label scanning is not configured yet.",
          ],
          invalid_provider_configuration: [
            "স্ক্যানারের মডেল সেটিং ঠিক নেই। সহায়তা নিন।",
            "The scanner model configuration is unsupported. Please ask for help.",
          ],
          unsupported_image_type: ["এই ছবির ধরন সমর্থিত নয়।", "This image type is not supported."],
          invalid_image_size: ["ছবিটি ৫ MB-এর মধ্যে রাখুন।", "Image must be 5 MB or smaller."],
          invalid_multipart: [
            "ছবিটি পাঠানো যায়নি। আবার চেষ্টা করুন।",
            "The image could not be uploaded. Try again.",
          ],
          image_required: ["কোনো ছবি পাওয়া যায়নি।", "No image was received."],
          invalid_provider_credentials: [
            "স্ক্যান সেবা সংযোগে সমস্যা। সহায়তা নিন।",
            "Scanner credentials are invalid. Please ask for help.",
          ],
          provider_timeout: [
            "লেবেল পড়তে সময় বেশি লাগছে। আবার চেষ্টা করুন।",
            "Label reading timed out. Please try again.",
          ],
          invalid_provider_response: [
            "লেবেল পড়া যায়নি। আবার ছবি তুলুন।",
            "The scanner returned an unreadable result. Retake the photo.",
          ],
          unreadable_label: [
            "লেবেলটি পড়া যায়নি। পরিষ্কার ছবি তুলুন।",
            "The label could not be read. Take a clearer photo.",
          ],
          provider_unavailable: [
            "স্ক্যান সেবা এখন পাওয়া যাচ্ছে না। পরে চেষ্টা করুন।",
            "Scanner service is unavailable. Try again later.",
          ],
        };
        const message = errors["error" in payload ? payload.error : "provider_unavailable"];
        setMessage(message ? message[language === "bn" ? 0 : 1] : copy.failed);
        setScanState("failed");
        return;
      }
      if (!canOpenFarmerReview(payload)) {
        setMessage(
          language === "bn"
            ? "লেবেলটি পড়া যায়নি। পরিষ্কার ছবি তুলুন।"
            : "The label could not be read. Take a clearer photo.",
        );
        setScanState("failed");
        return;
      }
      const scanned = payload;
      setResult(scanned);
      void loadPesticideReferences();
      setScanState("result");
    } catch {
      setMessage(
        language === "bn"
          ? "সংযোগ করা যায়নি। আবার চেষ্টা করুন।"
          : "Could not reach the scanner. Please try again.",
      );
      setScanState("failed");
    }
  };
  const scanImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const source = event.target.files?.[0];
    if (!source) return;
    resetScan();
    setCapturedFile(source);
    setPhotoUrl(URL.createObjectURL(source));
    event.target.value = "";
  };
  const runTestFixture = async (path: string) => {
    try {
      const response = await fetch(path);
      if (!response.ok) throw new Error("Could not load OCR test fixture.");
      const blob = await response.blob();
      const file = new File([blob], path.split("/").at(-1) ?? "test-label.png", {
        type: "image/png",
      });
      resetScan();
      setCapturedFile(file);
      await processLocalImage(file);
    } catch {
      setLocalOcrError(copy.localUnavailable);
      setLocalOcrState("failed");
    }
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!result || !canOpenFarmerReview(result)) return;
    const productName = result.product_name?.trim() || result.brand?.trim() || "";
    if (!productName) return;
    const form = new FormData(event.currentTarget);
    const ingredient = result.active_ingredients.map((item) => item.name).join(" + ");
    const { error } = await supabase.from("sprays").insert({
      grower_id: growerId,
      plot_id: plotId,
      product_name: productName,
      active_ingredient: ingredient,
      // The legacy column has no CHECK_NEEDED value. UNREADABLE is retained as
      // its conservative, non-approval fallback until Lovable updates the schema.
      verdict: "UNREADABLE",
      sprayed_on: String(form.get("sprayed_on")),
      provider: "scan",
    });
    if (error) {
      setMessage(language === "bn" ? "তথ্য সংরক্ষণ করা যায়নি।" : "Could not save the spray record.");
      return;
    }
    setMessage(copy.saved);
    await onChanged();
    if (onSaved) await onSaved(plotId);
    else setScanState("saved");
  };
  const status = {
    title: "CHECK NEEDED",
    bangla: "আরও যাচাই করা প্রয়োজন",
    className: "border-amber-300 bg-amber-50 text-amber-950",
  };
  const identityMatch = result
    ? matchPesticideIdentity(
        {
          productName: result.product_name ?? result.brand,
          activeIngredients: result.active_ingredients.map((item) => item.name),
          strength: result.strength,
          formulation: result.formulation,
          registrationNumber: result.registration_number,
          manufacturer: result.manufacturer,
        },
        pesticideReferences,
      )
    : null;
  const identityLabel: Record<IdentityMatchStatus, [string, string]> = {
    exact: ["যাচাইকৃত পরিচয় মিলেছে", "Exact identity match"],
    possible: ["সম্ভাব্য পরিচয় মিলেছে", "Possible identity match"],
    conflict: ["পরিচয়ের তথ্য মিলছে না", "Identity conflict"],
    unmatched: ["পরিচয় মেলেনি", "No identity match"],
  };
  return (
    <section id="grower" className="mx-auto max-w-6xl px-5 py-12">
      <div className="mb-5 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-3xl font-semibold">{copy.heading}</h2>
          <p className="mt-2 text-lg text-slate-600">{copy.support}</p>
        </div>
      </div>
      <div className="max-w-2xl rounded-2xl bg-white p-6 shadow-sm">
        {scanState === "ready" && (
          <div className="grid gap-3">
            {!cameraOpen ? (
              <button
                type="button"
                onClick={() => void openCamera()}
                className="min-h-48 rounded-xl bg-[#174d3b] px-6 text-xl font-bold text-white"
              >
                {copy.scan}
              </button>
            ) : (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  className="max-h-[60vh] w-full rounded-xl bg-black object-contain"
                />
                <button
                  type="button"
                  onClick={() => void capturePhoto()}
                  className="min-h-16 rounded-xl bg-emerald-700 text-xl font-bold text-white"
                >
                  {language === "bn" ? "ছবি তুলুন" : "Capture Photo"}
                </button>
              </>
            )}
            {cameraError && (
              <p role="alert" className="text-center text-amber-900">
                {cameraError}
              </p>
            )}
            <label className="cursor-pointer text-center underline">
              {language === "bn" ? "গ্যালারি থেকে ছবি বেছে নিন" : "Choose from Gallery"}
              <input type="file" accept="image/*" className="sr-only" onChange={scanImage} />
            </label>
            {showOcrTestFixtures && (
              <div className="grid gap-2 rounded border border-dashed border-slate-300 p-3 text-sm">
                <p>
                  {language === "bn"
                    ? "শুধু পরীক্ষার নমুনা · কাল্পনিক লেখা"
                    : "Test fixtures only · fictional label text"}
                </p>
                <button
                  type="button"
                  onClick={() => void runTestFixture("/test-fixtures/leaflink-label-clean.png")}
                  className="min-h-12 rounded border px-3"
                >
                  {language === "bn" ? "পরিষ্কার নমুনা OCR পরীক্ষা" : "Run clean sample OCR"}
                </button>
                <button
                  type="button"
                  onClick={() => void runTestFixture("/test-fixtures/leaflink-label-compact.png")}
                  className="min-h-12 rounded border px-3"
                >
                  {language === "bn" ? "ছোট লেখা OCR পরীক্ষা" : "Run compact text OCR"}
                </button>
              </div>
            )}
          </div>
        )}
        {capturedFile && scanState === "ready" && localOcrState !== "reading" && (
          <div className="grid gap-3">
            <img
              src={photoUrl ?? ""}
              alt={language === "bn" ? "তোলা ছবির প্রিভিউ" : "Captured photo preview"}
              className="max-h-80 w-full rounded-xl object-contain"
            />
            {localOcrState !== "failed" && (
              <div className="grid gap-3">
                <button
                  type="button"
                  onClick={() => void confirmPhoto()}
                  className="min-h-14 rounded bg-[#174d3b] font-bold text-white"
                >
                  {copy.localOcr}
                </button>
              </div>
            )}
            {localOcrState === "failed" && (
              <p role="alert" className="text-amber-900">
                {localOcrError}
              </p>
            )}
            <button
              type="button"
              onClick={() => void processImage(capturedFile)}
              className="min-h-12 rounded border border-slate-400 px-3 text-sm"
            >
              {copy.providerFallback}
            </button>
            <button
              type="button"
              onClick={() => {
                setCapturedFile(null);
                setLocalOcrState("idle");
                setLocalOcrResult(null);
                if (photoUrl) URL.revokeObjectURL(photoUrl);
                setPhotoUrl(null);
                void openCamera();
              }}
              className="min-h-14 rounded border font-bold"
            >
              {language === "bn" ? "আবার তুলুন" : "Retake"}
            </button>
          </div>
        )}
        {localOcrState === "reading" && (
          <div role="status" className="my-4 rounded-xl bg-slate-50 p-4 text-center">
            <p className="text-lg font-semibold">{copy.localReading}</p>
            <p className="mt-1 text-xs text-slate-600">{PADDLE_OCR_MODEL}</p>
          </div>
        )}
        {localOcrState === "complete" && localOcrResult && scanState === "ready" && (
          <LocalOcrResultView
            result={localOcrResult}
            language={language}
            references={pesticideReferences}
            lookupState={referenceLookupState}
            reviewValues={
              localReviewValues ?? createLabelReviewValues(extractLabelFields(localOcrResult.lines))
            }
            editedFields={localReviewEditedFields}
            onReviewFieldChange={(name, value) => {
              setLocalReviewValues((current) =>
                current ? { ...current, [name]: value } : current,
              );
              setLocalReviewEditedFields((current) =>
                current.includes(name) ? current : [...current, name],
              );
            }}
          />
        )}
        {scanState === "reading" && (
          <div className="flex min-h-48 flex-col items-center justify-center text-center">
            <span className="animate-pulse text-5xl">⌕</span>
            <p className="mt-4 text-2xl font-semibold">{copy.reading}</p>
          </div>
        )}
        {scanState === "failed" && (
          <div className="text-center">
            <p className="text-2xl font-semibold text-amber-900">{message || copy.failed}</p>
            <p className="mt-3 text-slate-600">
              {language === "bn"
                ? "ছবিটি আরও পরিষ্কার করে তুলুন অথবা কৃষি কর্মকর্তার সাহায্য নিন।"
                : "Try a clearer photo or ask an agricultural officer for help."}
            </p>
            <div className="mt-6">
              <button
                type="button"
                onClick={resetScan}
                className="min-h-14 rounded bg-[#174d3b] px-5 font-bold text-white"
              >
                {copy.scan}
              </button>
              <label className="ml-3 cursor-pointer underline">
                {language === "bn" ? "গ্যালারি থেকে বেছে নিন" : "Choose from Gallery"}
                <input type="file" accept="image/*" className="sr-only" onChange={scanImage} />
              </label>
              <button
                onClick={() =>
                  setMessage(
                    language === "bn"
                      ? "সহায়তার জন্য নিকটবর্তী কৃষি কর্মকর্তার সঙ্গে যোগাযোগ করুন।"
                      : "Please contact your local agricultural officer or extension professional.",
                  )
                }
                className="ml-3 rounded border border-slate-400 px-5 py-3 font-semibold"
              >
                {copy.help}
              </button>
            </div>
            {message && <p className="mt-4 text-sm text-slate-700">{message}</p>}
          </div>
        )}
        {(scanState === "result" || scanState === "confirmed") && result && (
          <div>
            <p className="text-center text-lg text-slate-600">{copy.found}</p>
            <h3 className="mt-2 text-center text-4xl font-bold">
              {result.product_name ?? result.brand}
            </h3>
            <div className={`mt-6 rounded-xl border-2 p-5 text-center ${status.className}`}>
              <p className="text-2xl font-bold">
                {language === "bn" ? status.bangla : status.title}
              </p>
              <p className="mt-2">{copy.check}</p>
              <p className="mt-3 text-sm">
                {language === "bn" ? "পণ্যের পরিচয়" : "Product identity"}:{" "}
                {referenceLookupState === "failed"
                  ? language === "bn"
                    ? "তথ্যসূত্র পাওয়া যায়নি"
                    : "Reference lookup unavailable"
                  : identityMatch
                    ? hasCompleteDemoIdentityMatch(identityMatch)
                      ? language === "bn"
                        ? "পণ্যের পরিচয় মিলেছে · শুধুমাত্র ডেমো ক্যাটালগ"
                        : "Product identity matched · demo catalogue only"
                      : identityLabel[identityMatch.status][language === "bn" ? 0 : 1]
                    : language === "bn"
                      ? "যাচাই বাকি"
                      : "Not checked yet"}
              </p>
              <p className="mt-1 text-sm">
                {language === "bn"
                  ? "পরিচয়ের মিল নিয়ন্ত্রক অনুমোদন নয়।"
                  : "An identity match is not regulatory approval."}
              </p>
            </div>
            <ScanTechnicalInformation result={result} language={language} />
            {scanState === "result" && (
              <div className="mt-6">
                <p className="text-center text-xl font-semibold">{copy.question}</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
                  <button
                    onClick={() => setScanState("confirmed")}
                    className="rounded bg-emerald-700 px-4 py-4 text-lg font-bold text-white"
                  >
                    {copy.yes}
                  </button>
                  <button
                    onClick={resetScan}
                    className="rounded border border-slate-400 px-4 py-4 text-lg font-bold"
                  >
                    {copy.no}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {scanState === "confirmed" && result && (
          <form onSubmit={submit} className="mt-6 border-t pt-6">
            <div className="grid gap-3">
              <select
                required
                value={growerId}
                onChange={(e) => {
                  setGrowerId(e.target.value);
                  setPlotId("");
                }}
                className="rounded border p-3 text-lg"
              >
                <option value="">{copy.grower}</option>
                {growers.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.first_name} — {g.village}
                  </option>
                ))}
              </select>
              <select
                required
                value={plotId}
                onChange={(e) => setPlotId(e.target.value)}
                className="rounded border p-3 text-lg"
              >
                <option value="">{copy.plot}</option>
                {plots
                  .filter((p) => p.grower_id === growerId)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
              </select>
              <label className="text-sm font-semibold">
                {copy.date}
                <input
                  required
                  name="sprayed_on"
                  type="date"
                  defaultValue={today}
                  className="mt-1 block w-full rounded border p-3 text-lg"
                />
              </label>
              <button className="rounded bg-[#174d3b] px-4 py-4 text-lg font-bold text-white">
                {copy.save}
              </button>
            </div>
          </form>
        )}
        {scanState === "saved" && result && (
          <div className="py-8 text-center">
            <p className="text-5xl text-emerald-700">✓</p>
            <p className="mt-3 text-2xl font-bold text-emerald-900">{copy.saved}</p>
            <p className="mt-2 text-slate-700">
              {result.product_name ?? result.brand} ·{" "}
              {status.title === "CHECK NEEDED" ? copy.check : status.title}
            </p>
            <button
              onClick={resetScan}
              className="mt-6 rounded bg-[#174d3b] px-5 py-3 font-semibold text-white"
            >
              {copy.scan}
            </button>
          </div>
        )}
        {photoUrl && scanState !== "ready" && (
          <img src={photoUrl} alt="" className="mx-auto mt-5 max-h-40 rounded object-contain" />
        )}
      </div>
    </section>
  );
}

export function LocalOcrResultView({
  result,
  language,
  references = [],
  lookupState = "idle",
  reviewValues,
  editedFields = [],
  onReviewFieldChange,
}: {
  result: PaddleOcrResult;
  language: "bn" | "en";
  references?: PesticideReference[];
  lookupState?: "idle" | "loading" | "loaded" | "failed";
  reviewValues?: LabelReviewValues;
  editedFields?: LabelReviewFieldName[];
  onReviewFieldChange?: (name: LabelReviewFieldName, value: string) => void;
}) {
  const bn = language === "bn";
  const label = (en: string, bd: string) => (bn ? bd : en);
  const modelSize =
    result.downloadedModelBytes === null
      ? label("not reported", "জানা যায়নি")
      : `${(result.downloadedModelBytes / (1024 * 1024)).toFixed(1)} MiB`;
  const memory =
    result.browserHeapBytes === null
      ? label("not available in this browser", "এই ব্রাউজারে পাওয়া যায়নি")
      : `${(result.browserHeapBytes / (1024 * 1024)).toFixed(1)} MiB JS heap`;
  return (
    <section
      aria-label={label("Local OCR result", "স্থানীয় OCR ফলাফল")}
      className="mt-4 rounded-xl border border-sky-200 bg-sky-50 p-4"
    >
      <p className="font-semibold">
        {label(
          "On-device OCR only · no approval decision",
          "ডিভাইসে লেখা পড়া · অনুমোদনের সিদ্ধান্ত নয়",
        )}
      </p>
      <p className="mt-1 text-xs text-slate-600">{PADDLE_OCR_MODEL}</p>
      <p className="mt-2 text-sm">
        {label("Average line confidence", "গড় লাইনের আত্মবিশ্বাস")}:{" "}
        {Math.round(result.averageConfidence * 100)}%
      </p>
      <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600">
        <span>{label("First initialization", "প্রথম চালু")}</span>
        <span>
          {result.initializationMs > 0
            ? `${Math.round(result.initializationMs)} ms`
            : label("cached", "আগে চালু হয়েছে")}
        </span>
        <span>{label("Scan time", "স্ক্যান সময়")}</span>
        <span>{Math.round(result.scanMs)} ms</span>
        <span>{label("Model download", "মডেল ডাউনলোড")}</span>
        <span>{modelSize}</span>
        <span>{label("Browser memory", "ব্রাউজার মেমরি")}</span>
        <span>{memory}</span>
        <span>{label("Runtime", "রানটাইম")}</span>
        <span>{result.backend}</span>
      </div>
      <h3 className="mt-4 font-semibold">{label("Text read from image", "ছবি থেকে পড়া লেখা")}</h3>
      {result.lines.length ? (
        <ul className="mt-2 space-y-2">
          {result.lines.map((line, index) => (
            <li
              key={`${index}-${line.text}`}
              className="flex min-w-0 items-start justify-between gap-3 rounded bg-white p-2"
            >
              <span className="min-w-0 whitespace-pre-wrap break-words">{line.text}</span>
              <span className="shrink-0 text-xs text-slate-500">
                {Math.round(line.confidence * 100)}%
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2 text-amber-900">
          {label(
            "No text detected. Take a clearer photo.",
            "কোনো লেখা শনাক্ত হয়নি। পরিষ্কার ছবি তুলুন।",
          )}
        </p>
      )}
      <StructuredLabelReview
        lines={result.lines}
        references={references}
        lookupState={lookupState}
        language={language}
        values={reviewValues ?? createLabelReviewValues(extractLabelFields(result.lines))}
        editedFields={editedFields}
        onFieldChange={onReviewFieldChange}
      />
    </section>
  );
}

function ScanButton({
  label,
  onChange,
}: {
  label: string;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  return (
    <label className="flex min-h-48 cursor-pointer flex-col items-center justify-center rounded-xl bg-[#174d3b] px-6 text-center text-xl font-bold text-white transition hover:bg-[#123d2e]">
      <span className="text-5xl">⌕</span>
      <span className="mt-3">{label}</span>
      <span className="mt-2 text-sm font-normal text-emerald-100">Camera / gallery</span>
      <input
        type="file"
        accept="image/*"
        capture="environment"
        className="sr-only"
        onChange={onChange}
      />
    </label>
  );
}

async function compressImage(file: File): Promise<File> {
  const image = await createImageBitmap(file);
  const scale = Math.min(1, 800 / Math.max(image.width, image.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(image.width * scale);
  canvas.height = Math.round(image.height * scale);
  canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (value) => (value ? resolve(value) : reject(new Error("Could not compress image"))),
      "image/jpeg",
      0.82,
    ),
  );
  return new File([blob], "pesticide-label.jpg", { type: "image/jpeg" });
}

function Association() {
  const [metrics, setMetrics] = useState<Record<string, unknown> | null>(null);
  const load = async () => {
    const { data } = await supabase.rpc("get_association_metrics");
    setMetrics(data && typeof data === "object" ? (data as Record<string, unknown>) : null);
  };
  return (
    <section id="association" className="bg-slate-100 px-5 py-12">
      <div className="mx-auto max-w-6xl">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-bold text-emerald-800">ASSOCIATION</p>
            <h2 className="text-3xl font-semibold">Demo oversight</h2>
          </div>
          <button
            onClick={() => void load()}
            className="rounded border border-emerald-800 px-3 py-2 text-sm"
          >
            Load metrics
          </button>
        </div>
        {metrics ? (
          <div className="mt-5 grid gap-4 sm:grid-cols-4">
            {["grower_count", "spray_count", "flagged_count", "enquiry_count"].map((key) => (
              <div key={key} className="rounded-lg bg-white p-4">
                <p className="text-sm text-slate-500">{key.replace("_", " ")}</p>
                <p className="text-3xl font-semibold">{String(metrics[key] ?? 0)}</p>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 text-slate-600">
            Load aggregate records. Individual buyer phone numbers are not exposed here.
          </p>
        )}
      </div>
    </section>
  );
}
