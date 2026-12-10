"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Camera,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";
import {
  CAMPUS_ZONES,
  ITEM_IMAGE_URLS,
  ItemCategory,
  ItemReport,
  computeMultimodalMatch,
  formatRelativeTime,
} from "@/lib/findora-engine";
import { PublicSafeReport } from "@/lib/ai/integrity";
import { NewReportInput } from "@/lib/findora-store";
import { cn } from "@/lib/utils";

export type ModalMode = "search" | "lost" | "found";

interface ReportModalProps {
  open: boolean;
  defaultType?: ModalMode;
  defaultZone?: string;
  reports?: PublicSafeReport[];
  onClose: () => void;
  onSubmit: (input: NewReportInput) => Promise<void> | void;
  onSelectMatch?: (caseId: string) => void;
}

const CATEGORIES: ItemCategory[] = [
  "Electronics",
  "IDs & Wallets",
  "Keys & Bags",
  "Accessories",
];

export function ReportItemModal({
  open,
  defaultType = "lost",
  defaultZone = CAMPUS_ZONES[0].name,
  reports = [],
  onClose,
  onSubmit,
  onSelectMatch,
}: ReportModalProps) {
  const [mode, setMode] = useState<ModalMode>(defaultType);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<ItemCategory>("Electronics");
  const [zone, setZone] = useState(defaultZone);
  const [specificSpot, setSpecificSpot] = useState("");
  const [description, setDescription] = useState("");
  const [secretDetail, setSecretDetail] = useState("");
  const [reporterName, setReporterName] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [photoFileName, setPhotoFileName] = useState<string | null>(null);

  React.useEffect(() => {
    if (open) {
      setMode(defaultType);
      setZone(defaultZone);
    }
  }, [open, defaultType, defaultZone]);

  const rankedSearchMatches = useMemo(() => {
    if (mode !== "search") return [];
    const q = searchQuery.trim();
    const zoneObj =
      CAMPUS_ZONES.find((z) => z.name === zone) || CAMPUS_ZONES[0];

    const syntheticQuery: ItemReport = {
      id: "#QUERY",
      type: "lost",
      title: q || (photoFileName ? `${category} photo upload` : "AirPods navy"),
      category,
      description: q || `${category} item near ${zone}`,
      imageUrl: photoPreview || ITEM_IMAGE_URLS[category],
      visualTags: `${q} ${photoFileName || ""} ${category}`
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, " ")
        .split(/\s+/)
        .filter((w) => w.length >= 2),
      location: {
        zone: zoneObj.name,
        lat: zoneObj.lat,
        lng: zoneObj.lng,
        specificSpot: zoneObj.name,
      },
      timestamp: new Date().toISOString(),
      minutesAgo: 5,
      secretAttributes: q ? [q] : [],
      reporter: {
        name: "Search Query",
        handle: "@search",
        hue: 200,
        avatarUrl: "",
      },
      status: "reported",
      handoffPin: "0000",
      handoffSpot: zoneObj.desk,
      verificationQuiz: {
        question: "",
        options: [],
        correctIndex: 0,
      },
    };

    return reports
      .map((candidate) => {
        const breakdown = computeMultimodalMatch(syntheticQuery, candidate);
        const textBoost =
          q &&
          `${candidate.title} ${candidate.description} ${candidate.location.zone}`
            .toLowerCase()
            .includes(q.toLowerCase())
            ? 12
            : 0;
        return {
          item: candidate,
          breakdown: {
            ...breakdown,
            totalScore: Math.min(99, breakdown.totalScore + textBoost),
          },
        };
      })
      .sort((a, b) => b.breakdown.totalScore - a.breakdown.totalScore)
      .slice(0, 4);
  }, [mode, searchQuery, zone, category, photoPreview, photoFileName, reports]);

  if (!open) return null;

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setPhotoFileName(file.name);
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setPhotoPreview(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "search") return;
    if (!title.trim() || !description.trim()) return;
    await onSubmit({
      title,
      type: mode,
      category,
      zone,
      specificSpot,
      description,
      secretDetail: secretDetail || "Unique scuff mark on lower edge",
      reporterName,
    });
    setTitle("");
    setSpecificSpot("");
    setDescription("");
    setSecretDetail("");
    setPhotoPreview(null);
    setPhotoFileName(null);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{
        background: "rgba(15, 23, 42, 0.48)",
        backdropFilter: "blur(6px)",
      }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl border border-[rgba(18,21,28,0.08)] text-[#12151C]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 mb-1.5">
              <Sparkles className="w-3.5 h-3.5 text-[#D97706]" />
              FINDORA Multimodal Engine
            </div>
            <h2 className="text-lg font-bold text-[#12151C] tracking-tight">
              AI Search &amp; Report
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Search live matches by photo &amp; description, or log a new Lost/Found case.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 3-Tab Mode Switcher */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-xl bg-[#F6F3EC] mb-4">
          <button
            type="button"
            onClick={() => setMode("search")}
            className={cn(
              "inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "search"
                ? "bg-[#F59E0B] text-[#12151C] shadow-sm"
                : "text-slate-600 hover:text-[#12151C]"
            )}
          >
            <Search className="w-3.5 h-3.5" />
            Instant AI Search
          </button>
          <button
            type="button"
            onClick={() => setMode("lost")}
            className={cn(
              "rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "lost"
                ? "bg-white text-rose-600 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Report Lost
          </button>
          <button
            type="button"
            onClick={() => setMode("found")}
            className={cn(
              "rounded-lg py-2 text-xs font-semibold transition-all",
              mode === "found"
                ? "bg-white text-emerald-600 shadow-sm"
                : "text-slate-600 hover:text-slate-900"
            )}
          >
            Report Found
          </button>
        </div>

        {/* Photo Upload Bar (shared across Search & Report) */}
        <div className="mb-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              {photoPreview ? (
                <img
                  src={photoPreview}
                  alt="Uploaded item"
                  className="h-11 w-11 rounded-lg object-cover border border-slate-200"
                />
              ) : (
                <div className="flex h-11 w-11 items-center justify-center rounded-lg bg-amber-100 text-[#D97706]">
                  <Camera className="h-5 w-5" />
                </div>
              )}
              <div>
                <div className="text-xs font-bold text-slate-800">
                  {photoFileName || "Upload item photo (optional)"}
                </div>
                <div className="text-[11px] text-slate-500">
                  Extracts visual embeddings &amp; color tags for 45% visual scoring
                </div>
              </div>
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg bg-white border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors">
              <Upload className="h-3.5 w-3.5" />
              Upload
              <input
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="hidden"
              />
            </label>
          </div>
        </div>

        {mode === "search" ? (
          <div className="space-y-3.5">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
              <div className="sm:col-span-2 relative">
                <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Describe item (e.g. navy AirPods, caramel wallet, Subaru key)..."
                  className="w-full rounded-xl border border-[rgba(18,21,28,0.12)] pl-8 pr-3 py-2 text-xs text-[#12151C] placeholder:text-slate-400 focus:border-[#D97706] focus:outline-none"
                />
              </div>
              <select
                value={zone}
                onChange={(e) => setZone(e.target.value)}
                className="rounded-xl border border-[rgba(18,21,28,0.12)] px-3 py-2 text-xs font-semibold text-[#12151C] bg-white focus:border-[#D97706] focus:outline-none"
              >
                {CAMPUS_ZONES.map((z) => (
                  <option key={z.name} value={z.name}>
                    {z.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <span>Ranked Multimodal Matches</span>
                <span>45% Visual · 25% Spatial · 20% Time · 10% Cat</span>
              </div>
              {rankedSearchMatches.map(({ item, breakdown }) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3 hover:border-emerald-400 transition-colors"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold text-slate-900">
                        {item.id}
                      </span>
                      <span
                        className={cn(
                          "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase",
                          item.type === "lost"
                            ? "bg-rose-50 text-rose-700"
                            : "bg-emerald-50 text-emerald-700"
                        )}
                      >
                        {item.type}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {item.location.zone} · {formatRelativeTime(item.minutesAgo)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-xs font-bold text-slate-900">
                      {item.title}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-500">
                      <span>Visual {breakdown.visualScore}%</span>
                      <span>·</span>
                      <span>Spatial {breakdown.spatialScore}%</span>
                      <span>·</span>
                      <span>Time {breakdown.temporalScore}%</span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <div className="rounded-xl bg-amber-50 px-2.5 py-1 text-center">
                      <div className="text-xs font-extrabold text-[#D97706]">
                        {breakdown.totalScore}%
                      </div>
                      <div className="text-[9px] text-amber-700">Match</div>
                    </div>
                    {onSelectMatch ? (
                      <button
                        type="button"
                        onClick={() => {
                          onSelectMatch(item.id);
                          onClose();
                        }}
                        className="rounded-lg bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#D97706]"
                      >
                        Inspect
                      </button>
                    ) : (
                      <Link
                        href="/dashboard"
                        onClick={onClose}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#12151C] px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#D97706]"
                      >
                        Verify
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Item Title *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. AirPods Pro 2 in Navy Silicone Case"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as ItemCategory)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-emerald-500 focus:outline-none"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-slate-400" />
                    Location Zone
                  </span>
                </label>
                <select
                  value={zone}
                  onChange={(e) => setZone(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 bg-white focus:border-emerald-500 focus:outline-none"
                >
                  {CAMPUS_ZONES.map((z) => (
                    <option key={z.name} value={z.name}>
                      {z.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Specific Spot
                </label>
                <input
                  type="text"
                  value={specificSpot}
                  onChange={(e) => setSpecificSpot(e.target.value)}
                  placeholder="e.g. 3rd Floor Carrel #14"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Your Name
                </label>
                <input
                  type="text"
                  value={reporterName}
                  onChange={(e) => setReporterName(e.target.value)}
                  placeholder="Alex Rivera"
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visual Description &amp; Context *
              </label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Color, brand, scratches, or where it was placed..."
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  Secret Identifying Detail (for Ownership Quiz)
                </span>
              </label>
              <input
                type="text"
                value={secretDetail}
                onChange={(e) => setSecretDetail(e.target.value)}
                placeholder="e.g. NASA sticker on bottom, lockscreen wallpaper, engraved initials"
                className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 transition-colors"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#F59E0B] px-4 py-2 text-xs font-bold text-[#12151C] hover:bg-[#D97706] hover:text-white transition-colors"
              >
                Submit &amp; Run AI Match
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
