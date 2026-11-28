import { createFileRoute } from "@tanstack/react-router";
import { QRCodeSVG } from "qrcode.react";
import { type ChangeEvent, type FormEvent, useEffect, useRef, useState } from "react";
import { Home, ScanLine, ClipboardList, QrCode, Share2, Download, Copy } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { checkPesticide, containsParaquat } from "@/lib/pesticide";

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
type ScanResult = {
  brand: string;
  active_ingredients: string[];
  strength: string;
  formulation: string;
  confidence: number;
};

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "LeafLink | Tea traceability" },
      { name: "description", content: "From the grower's field to the buyer's door. With proof." },
    ],
  }),
});

function Index() {
  const [lots, setLots] = useState<Lot[]>([]);
  const [growers, setGrowers] = useState<Grower[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [selectedLotId, setSelectedLotId] = useState<string | null>(null);
  const [notice, setNotice] = useState("Loading marketplace lots…");
  const [language, setLanguage] = useState<"bn" | "en">("bn");
  const [screen, setScreen] = useState<
    "home" | "scan" | "records" | "passports" | "passport" | "create-lot"
  >("home");
  const [growerId, setGrowerId] = useState("");
  const [sprays, setSprays] = useState<Spray[]>([]);
  const [passportLot, setPassportLot] = useState<Lot | null>(null);
  const [pendingPlot, setPendingPlot] = useState("");

  useEffect(() => {
    const saved = localStorage.getItem("leaflink-language");
    if (saved === "en" || saved === "bn") setLanguage(saved);
    setGrowerId(localStorage.getItem("leaflink-grower") ?? "");
  }, []);

  const load = async () => {
    const [lotResult, growerResult, plotResult] = await Promise.all([
      supabase
        .from("lots")
        .select("id,grower_id,plot_id,grade,kg,price_per_kg,ready_on")
        .order("ready_on"),
      supabase.from("growers").select("id,first_name,village"),
      supabase.from("plots").select("id,grower_id,name"),
    ]);
    if (lotResult.error || growerResult.error || plotResult.error) {
      setNotice(
        "Could not load demo data. Check the Lovable Cloud connection and published schema.",
      );
      return;
    }
    setLots(lotResult.data ?? []);
    setGrowers(growerResult.data ?? []);
    setPlots(plotResult.data ?? []);
    setNotice(lotResult.data?.length ? "Live demo records" : "No listed lots yet.");
  };
  useEffect(() => {
    setSelectedLotId(new URLSearchParams(window.location.search).get("passport"));
    void load();
  }, []);
  useEffect(() => {
    if (!growerId && growers.length) {
      setGrowerId(growers[0]!.id);
      localStorage.setItem("leaflink-grower", growers[0]!.id);
    }
  }, [growers, growerId]);
  const refreshSprays = async () => {
    if (!growerId) return;
    const { data } = await supabase
      .from("sprays")
      .select("id,product_name,active_ingredient,verdict,sprayed_on,plot_id")
      .eq("grower_id", growerId)
      .order("sprayed_on", { ascending: false });
    setSprays((data ?? []) as Spray[]);
  };
  useEffect(() => {
    void refreshSprays();
  }, [growerId]);

  return (
    <FarmerExperience
      language={language}
      setLanguage={(v) => {
        setLanguage(v);
        localStorage.setItem("leaflink-language", v);
      }}
      screen={screen}
      setScreen={setScreen}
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
      pendingPlot={pendingPlot}
      setPendingPlot={setPendingPlot}
    />
  );

  const selectedLot = lots.find((lot) => lot.id === selectedLotId);
  const selectLot = (id: string) => {
    setSelectedLotId(id);
    window.history.replaceState({}, "", `/?passport=${encodeURIComponent(id)}`);
    document.getElementById("passport")?.scrollIntoView({ behavior: "smooth" });
  };
  return (
    <main className="min-h-screen bg-[#f7f7f1] text-slate-900">
      <header className="border-b border-emerald-900/10 bg-[#174d3b] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-4">
          <a href="/" className="text-xl font-bold">
            পাতা-লিংক <span className="font-normal text-emerald-100">LeafLink</span>
          </a>
          <nav className="flex gap-4 text-sm">
            <a href="#marketplace">Marketplace</a>
            <a href="#grower">Grower diary</a>
            <a href="#association">Association</a>
          </nav>
        </div>
      </header>
      <section className="bg-[#174d3b] px-5 pb-14 pt-10 text-white">
        <div className="mx-auto max-w-6xl">
          <p className="text-sm font-semibold tracking-widest text-emerald-200">
            NORTH BENGAL TEA TRACEABILITY
          </p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold sm:text-6xl">
            From the grower’s field to the buyer’s door. With proof.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-emerald-50">
            Lot passports, recorded spray history, and direct enquiries—an honest traceability
            record, never a safety guarantee.
          </p>
        </div>
      </section>
      <section id="marketplace" className="mx-auto max-w-6xl px-5 py-10">
        <div className="flex items-end justify-between">
          <div>
            <p className="text-sm font-bold text-emerald-800">BUYER MARKETPLACE</p>
            <h2 className="text-3xl font-semibold">Available tea lots</h2>
          </div>
          <button
            className="rounded border border-emerald-800 px-3 py-2 text-sm"
            onClick={() => void load()}
          >
            Refresh
          </button>
        </div>
        <p className="my-4 text-sm text-slate-600">{notice}</p>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {lots.map((lot) => (
            <LotCard
              key={lot.id}
              lot={lot}
              grower={growers.find((g) => g.id === lot.grower_id)}
              plot={plots.find((p) => p.id === lot.plot_id)}
              onSelect={selectLot}
            />
          ))}
        </div>
      </section>
      {selectedLot && (
        <Passport
          lot={selectedLot}
          grower={growers.find((g) => g.id === selectedLot.grower_id)}
          plot={plots.find((p) => p.id === selectedLot.plot_id)}
          onClose={() => setSelectedLotId(null)}
        />
      )}
      <GrowerDiary growers={growers} plots={plots} onChanged={load} />
      <Association />
      <footer className="bg-slate-950 px-5 py-8 text-center text-sm text-slate-300">
        LeafLink hackathon MVP · Candidate pesticide data requires human verification.
      </footer>
    </main>
  );
}

function FarmerExperience(props: {
  language: "bn" | "en";
  setLanguage: (v: "bn" | "en") => void;
  screen: "home" | "scan" | "records" | "passports" | "passport" | "create-lot";
  setScreen: (v: "home" | "scan" | "records" | "passports" | "passport" | "create-lot") => void;
  growers: Grower[];
  plots: Plot[];
  lots: Lot[];
  sprays: Spray[];
  growerId: string;
  setGrowerId: (v: string) => void;
  refresh: () => Promise<void>;
  passportLot: Lot | null;
  setPassportLot: (v: Lot | null) => void;
  pendingPlot: string;
  setPendingPlot: (v: string) => void;
}) {
  const {
    language: lang,
    setLanguage,
    screen,
    setScreen,
    growers,
    plots,
    lots,
    sprays,
    growerId,
    setGrowerId,
    refresh,
    passportLot,
    setPassportLot,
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
    <main className="min-h-screen bg-[#E6EFEC] pb-[calc(5rem+env(safe-area-inset-bottom))] font-sans text-[#0B2530]">
      <header className="mx-auto flex max-w-xl items-center justify-between bg-[#0B2530] px-4 py-3 text-white">
        <strong className="text-xl">পাতা-লিংক · LeafLink</strong>
        <button
          className="min-h-12 rounded-full border px-4"
          onClick={() => setLanguage(bn ? "en" : "bn")}
        >
          {bn ? "English" : "বাংলা"}
        </button>
      </header>
      {screen === "home" && (
        <div className="mx-auto max-w-xl px-4 py-5">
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
            <ScanLine size={40} className="text-[#F2B66D]" />
            <span>
              <span className="block text-3xl font-bold">{tr.hero}</span>
              <span className="mt-2 block text-lg">{tr.sub}</span>
            </span>
            <span className="rounded-xl bg-[#F2B66D] p-4 text-center text-lg font-bold text-[#0B2530]">
              {tr.open}
            </span>
          </button>
          <section className="mt-5 rounded-2xl bg-white p-4">
            <h2 className="text-xl font-bold">{tr.passport}</h2>
            {ownLots[0] ? (
              <div className="mt-3 flex items-center gap-4">
                <QRCodeSVG value={`${location.origin}/?passport=${ownLots[0].id}`} size={72} />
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
      {screen === "passports" && (
        <section className="mx-auto max-w-xl px-4 py-5">
          <h1 className="text-2xl font-bold">{tr.passport}</h1>
          {ownLots.map((l) => (
            <article key={l.id} className="mt-3 rounded-xl bg-white p-4">
              <div className="flex items-center gap-3">
                <QRCodeSVG value={`${location.origin}/?passport=${l.id}`} size={72} />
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
                kg: Number(f.get("kg") || 1),
                price_per_kg: 1,
                ready_on: String(f.get("ready_on")),
              })
              .select("id,grower_id,plot_id,grade,kg,price_per_kg,ready_on")
              .single();
            if (error || !data) return;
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
            placeholder="Quantity (optional)"
            className="mt-3 min-h-12 w-full rounded border p-3"
          />
          <button className="mt-3 min-h-12 rounded bg-[#0B2530] px-5 text-white">Save</button>
        </form>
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
  const svg = document.querySelector("#passport-qr svg") as SVGSVGElement | null;
  if (!svg) return;
  const blob = new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `leaflink-${id}.svg`;
  a.click();
  URL.revokeObjectURL(url);
}

function LotCard({
  lot,
  grower,
  plot,
  onSelect,
}: {
  lot: Lot;
  grower?: Grower;
  plot?: Plot;
  onSelect: (id: string) => void;
}) {
  return (
    <article className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <div className="flex justify-between">
        <span className="rounded-full bg-emerald-50 px-2 py-1 text-xs font-bold text-emerald-800">
          {lot.grade}
        </span>
        <span className="text-sm text-slate-500">Ready {lot.ready_on}</span>
      </div>
      <h3 className="mt-4 text-2xl font-semibold">{lot.kg} kg</h3>
      <p className="mt-1 text-slate-600">
        ₹{lot.price_per_kg}/kg · {plot?.name ?? "Plot"}
      </p>
      <p className="mt-4 text-sm text-slate-500">
        {grower?.first_name ?? "Grower"}, {grower?.village ?? "North Bengal"}
      </p>
      <button
        onClick={() => onSelect(lot.id)}
        className="mt-5 w-full rounded bg-[#174d3b] px-3 py-2 font-medium text-white"
      >
        View Leaf Passport
      </button>
    </article>
  );
}

function Passport({
  lot,
  grower,
  plot,
  onClose,
  language = "en",
}: {
  lot: Lot;
  grower?: Grower;
  plot?: Plot;
  onClose: () => void;
  language?: "bn" | "en";
}) {
  const [sprays, setSprays] = useState<Spray[]>([]);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    void supabase
      .from("sprays")
      .select("id,product_name,active_ingredient,verdict,sprayed_on")
      .eq("plot_id", lot.plot_id)
      .order("sprayed_on", { ascending: false })
      .then(({ data }) => setSprays(data ?? []));
  }, [lot.plot_id]);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const { error } = await supabase.from("enquiries").insert({
      lot_id: lot.id,
      buyer_name: String(form.get("buyer_name")),
      company: String(form.get("company")) || null,
      phone: String(form.get("phone")),
      kg: Number(form.get("kg")),
      message: String(form.get("message")),
    });
    if (error) {
      alert("The enquiry could not be saved. Please try again.");
      return;
    }
    setSent(true);
    event.currentTarget.reset();
  };
  const url = `${window.location.origin}/?passport=${lot.id}`;
  return (
    <section id="passport" className="border-y border-emerald-900/10 bg-emerald-50 px-5 py-10">
      <div className="mx-auto grid max-w-6xl gap-7 lg:grid-cols-[1.2fr_.8fr]">
        <article className="rounded-xl bg-white p-6 shadow-sm">
          <div className="flex justify-between gap-4">
            <div>
              <p className="text-sm font-bold tracking-widest text-emerald-800">LEAF PASSPORT</p>
              <h2 className="mt-1 text-3xl font-semibold">
                {lot.grade} · {lot.kg} kg
              </h2>
              <p className="mt-2 text-slate-600">
                {grower?.first_name}, {grower?.village} · {plot?.name}
              </p>
            </div>
            <span id="passport-qr">
              <QRCodeSVG value={url} size={92} />
            </span>
          </div>
          <div className="mt-6 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
            <strong>Record status: CHECK NEEDED.</strong> This candidate dataset is incomplete and
            unverified. A passport records history; it does not certify safety or pesticide-free
            status.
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
              Share
            </button>
            <button className="min-h-12 rounded border px-3" onClick={() => void copyLink(lot.id)}>
              Copy link
            </button>
            <button className="min-h-12 rounded border px-3" onClick={() => void saveQr(lot.id)}>
              Download QR
            </button>
          </div>
          <ul className="mt-2 divide-y text-sm">
            {sprays.length ? (
              sprays.map((s) => (
                <li key={s.id} className="py-2">
                  <strong>{s.sprayed_on}</strong> · {s.product_name} · {s.active_ingredient}{" "}
                  <span className="text-amber-800">({s.verdict})</span>
                </li>
              ))
            ) : (
              <li className="py-2 text-slate-500">No spray records listed for this plot.</li>
            )}
          </ul>
          <button onClick={onClose} className="mt-6 text-sm font-medium text-emerald-800">
            Close passport
          </button>
        </article>
        <form onSubmit={submit} className="rounded-xl bg-white p-6 shadow-sm">
          <p className="text-sm font-bold text-emerald-800">BUYER ENQUIRY</p>
          <h3 className="mt-1 text-2xl font-semibold">Ask about this lot</h3>
          {sent && (
            <p className="mt-3 rounded bg-emerald-50 p-3 text-sm">
              Enquiry saved. The grower can review it privately.
            </p>
          )}
          <div className="mt-4 grid gap-3">
            <input
              required
              name="buyer_name"
              minLength={2}
              placeholder="Your name"
              className="rounded border p-2"
            />
            <input name="company" placeholder="Company (optional)" className="rounded border p-2" />
            <input
              required
              name="phone"
              minLength={7}
              placeholder="Phone number"
              className="rounded border p-2"
            />
            <input
              required
              name="kg"
              type="number"
              min="1"
              max={lot.kg}
              placeholder="Quantity (kg)"
              className="rounded border p-2"
            />
            <textarea
              required
              name="message"
              minLength={5}
              maxLength={1200}
              placeholder="Message"
              className="min-h-24 rounded border p-2"
            />
            <button className="rounded bg-[#174d3b] px-3 py-2 font-medium text-white">
              Send enquiry
            </button>
          </div>
          <p className="mt-3 text-xs text-slate-500">
            Buyer phone numbers are never shown on public passports.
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
  const [result, setResult] = useState<ScanResult | null>(null);
  const [message, setMessage] = useState("");
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const today = new Date().toISOString().slice(0, 10);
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
        };
  const resetScan = () => {
    stopCamera();
    setScanState("ready");
    setResult(null);
    setMessage("");
    setCapturedFile(null);
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    setPhotoUrl(null);
  };
  const stopCamera = () => {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  };
  useEffect(
    () => () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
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
    await processImage(capturedFile);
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
      if (!response.ok) throw new Error("Scanner is unavailable");
      const scanned = (await response.json()) as ScanResult;
      if (!scanned.brand || !scanned.active_ingredients?.length)
        throw new Error("Unreadable label");
      setResult(scanned);
      setScanState("result");
    } catch {
      setScanState("failed");
    }
  };
  const scanImage = async (event: ChangeEvent<HTMLInputElement>) => {
    const source = event.target.files?.[0];
    if (!source) return;
    resetScan();
    await processImage(source);
    event.target.value = "";
  };
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!result) return;
    const form = new FormData(event.currentTarget);
    const ingredient = result.active_ingredients.join(" + ");
    const verdict = checkPesticide(
      {
        active_ingredient: ingredient,
        formulation: result.formulation,
        strength: result.strength,
      },
      [],
      false,
    );
    const { error } = await supabase.from("sprays").insert({
      grower_id: growerId,
      plot_id: plotId,
      product_name: result.brand,
      active_ingredient: ingredient,
      verdict: containsParaquat(ingredient) ? "NOT_APPROVED" : verdict.verdict,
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
  const status =
    result && containsParaquat(result.active_ingredients.join(" + "))
      ? {
          title: "WITHDRAWN PRODUCT IDENTIFIED",
          bangla: "প্রত্যাহার করা পণ্য শনাক্ত হয়েছে",
          className: "border-red-300 bg-red-50 text-red-950",
        }
      : {
          title: "CHECK NEEDED",
          bangla: "আরও যাচাই করা প্রয়োজন",
          className: "border-amber-300 bg-amber-50 text-amber-950",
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
          </div>
        )}
        {capturedFile && scanState === "ready" && (
          <div className="grid gap-3">
            <img
              src={photoUrl ?? ""}
              alt={language === "bn" ? "তোলা ছবির প্রিভিউ" : "Captured photo preview"}
              className="max-h-80 w-full rounded-xl object-contain"
            />
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setCapturedFile(null);
                  if (photoUrl) URL.revokeObjectURL(photoUrl);
                  setPhotoUrl(null);
                  void openCamera();
                }}
                className="min-h-14 rounded border font-bold"
              >
                {language === "bn" ? "আবার তুলুন" : "Retake"}
              </button>
              <button
                type="button"
                onClick={() => void confirmPhoto()}
                className="min-h-14 rounded bg-[#174d3b] font-bold text-white"
              >
                {language === "bn" ? "নিশ্চিত করুন" : "Confirm"}
              </button>
            </div>
          </div>
        )}
        {scanState === "reading" && (
          <div className="flex min-h-48 flex-col items-center justify-center text-center">
            <span className="animate-pulse text-5xl">⌕</span>
            <p className="mt-4 text-2xl font-semibold">{copy.reading}</p>
          </div>
        )}
        {scanState === "failed" && (
          <div className="text-center">
            <p className="text-2xl font-semibold text-amber-900">{copy.failed}</p>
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
            <h3 className="mt-2 text-center text-4xl font-bold">{result.brand}</h3>
            <div className={`mt-6 rounded-xl border-2 p-5 text-center ${status.className}`}>
              <p className="text-2xl font-bold">
                {language === "bn" ? status.bangla : status.title}
              </p>
              <p className="mt-2">
                {status.title === "CHECK NEEDED"
                  ? copy.check
                  : "Paraquat is withdrawn under the Tea Board circular dated 29 September 2026."}
              </p>
            </div>
            <details className="mt-4 rounded border p-3 text-sm">
              <summary className="cursor-pointer font-semibold">
                Technical information / প্রযুক্তিগত তথ্য
              </summary>
              <p className="mt-2">
                Ingredients: {result.active_ingredients.join(", ")}
                <br />
                Strength: {result.strength || "Not read"}
                <br />
                Formulation: {result.formulation || "Not read"}
                <br />
                Confidence: {Math.round(result.confidence * 100)}%
              </p>
            </details>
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
              {result.brand} · {status.title === "CHECK NEEDED" ? copy.check : status.title}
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
