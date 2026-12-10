import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Edit3,
  Eye,
  Lock,
  ScanSearch,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  CAMPUS_LANDMARKS,
  ITEM_CATEGORIES,
  VALIDATION_LIMITS,
  formatTimestamp,
  type FoundReport,
  type GeminiVisualAnalysis,
  type LostReport,
  type UserProfile,
} from '../types/findora.ts';
import {
  analyzeEvidencePhoto,
  updateEvidencePhotoVisibility,
  uploadEvidencePhoto,
} from '../services/apiClient.ts';
import {
  createFoundReport,
  createLostReport,
  deleteFoundReport,
  deleteLostReport,
  saveVerificationQuestionSet,
  updateFoundReport,
  updateLostReport,
} from '../services/firestoreService.ts';
import { ProtectedImage } from './ProtectedImage.tsx';

interface ReportFormViewProps {
  mode: 'lost' | 'found';
  profile: UserProfile;
  reports: Array<LostReport | FoundReport>;
  onRefresh: () => Promise<void>;
  onOpenDossier: (target: { reportId: string; sourceType: 'lost' | 'found' }) => void;
}

export const ReportFormView: React.FC<ReportFormViewProps> = ({
  mode,
  profile,
  reports,
  onRefresh,
  onOpenDossier,
}) => {
  const [editingId, setEditingId] = useState<string | null>(null);
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<string>(ITEM_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [primaryColor, setPrimaryColor] = useState('');
  const [secondaryColorsText, setSecondaryColorsText] = useState('');
  const [brand, setBrand] = useState('');
  const [material, setMaterial] = useState('');
  const [shape, setShape] = useState('');
  const [featuresText, setFeaturesText] = useState('');
  const [locationName, setLocationName] = useState('');
  const [includeCoordinates, setIncludeCoordinates] = useState(true);
  const [latitude, setLatitude] = useState<string>('');
  const [longitude, setLongitude] = useState<string>('');
  const [incidentAt, setIncidentAt] = useState(() => new Date().toISOString().slice(0, 16));
  const [additionalNotes, setAdditionalNotes] = useState('');
  const [visibility, setVisibility] = useState<'campus' | 'private'>('campus');

  // Optional private ownership verification challenge
  const [question1, setQuestion1] = useState('');
  const [answer1, setAnswer1] = useState('');
  const [question2, setQuestion2] = useState('');
  const [answer2, setAnswer2] = useState('');

  // Photo & Gemini visual detective states
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string>('');
  const [aiResult, setAiResult] = useState<GeminiVisualAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(null);
    setItemName('');
    setCategory(ITEM_CATEGORIES[0]);
    setDescription('');
    setPrimaryColor('');
    setSecondaryColorsText('');
    setBrand('');
    setMaterial('');
    setShape('');
    setFeaturesText('');
    setLocationName('');
    setLatitude('');
    setLongitude('');
    setIncidentAt(new Date().toISOString().slice(0, 16));
    setAdditionalNotes('');
    setVisibility('campus');
    setQuestion1('');
    setAnswer1('');
    setQuestion2('');
    setAnswer2('');
    setSelectedFile(null);
    setPreviewUrl(null);
    setUploadedPhotoUrl('');
    setAiResult(null);
    setAiError(null);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    setAiError(null);
    setFormError(null);
    if (!file) return;

    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setFormError('Only JPEG, PNG, and WEBP photographs are supported.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setFormError('Photograph must be 5 MB or smaller.');
      return;
    }
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setAiResult(null);
  };

  const handleAnalyzeWithGemini = async () => {
    if (!selectedFile) {
      setAiError('Select a photograph before running Gemini Visual Analysis.');
      return;
    }
    setAnalyzing(true);
    setAiError(null);
    try {
      const { analysis } = await analyzeEvidencePhoto(selectedFile);
      setAiResult(analysis);
      // Populate editable fields without locking user edits
      setItemName(analysis.itemName || itemName);
      if (ITEM_CATEGORIES.includes(analysis.category as (typeof ITEM_CATEGORIES)[number])) {
        setCategory(analysis.category);
      }
      setPrimaryColor(analysis.primaryColor || '');
      setSecondaryColorsText(analysis.secondaryColors.join(', '));
      setMaterial(analysis.material || '');
      setShape(analysis.shape || '');
      setBrand(analysis.visibleBrand ?? '');
      setFeaturesText(analysis.distinctiveFeatures.join(', '));
      setDescription(analysis.description || '');
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Gemini visual analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleSelectLandmark = (landmarkName: string) => {
    const found = CAMPUS_LANDMARKS.find((l) => l.name === landmarkName);
    if (!found) return;
    setLocationName(found.name);
    setIncludeCoordinates(true);
    setLatitude(String(found.latitude));
    setLongitude(String(found.longitude));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (itemName.trim().length < 2) {
      setFormError('Item name must be at least 2 characters.');
      return;
    }
    if (description.trim().length < 5) {
      setFormError('Please provide a clear description (at least 5 characters).');
      return;
    }
    if (locationName.trim().length < 2) {
      setFormError('Location name is required.');
      return;
    }

    let parsedLat: number | undefined;
    let parsedLng: number | undefined;
    if (includeCoordinates && latitude.trim() !== '' && longitude.trim() !== '') {
      const latNum = Number(latitude);
      const lngNum = Number(longitude);
      if (Number.isNaN(latNum) || Number.isNaN(lngNum) || latNum < -90 || latNum > 90 || lngNum < -180 || lngNum > 180) {
        setFormError('Enter valid latitude (-90 to 90) and longitude (-180 to 180), or leave coordinates blank.');
        return;
      }
      parsedLat = latNum;
      parsedLng = lngNum;
    }

    setSubmitting(true);
    try {
      let finalPhotoUrl = uploadedPhotoUrl;
      if (selectedFile) {
        const uploaded = await uploadEvidencePhoto(selectedFile, visibility);
        finalPhotoUrl = uploaded.photoUrl;
      }

      const secondaryColors = secondaryColorsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, VALIDATION_LIMITS.SECONDARY_COLORS_MAX);

      const featureList = featuresText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, VALIDATION_LIMITS.FEATURES_MAX);

      if (editingId) {
        const isoIncident = new Date(incidentAt).toISOString();
        const coordUpdates =
          parsedLat !== undefined && parsedLng !== undefined
            ? { latitude: parsedLat, longitude: parsedLng }
            : { latitude: null, longitude: null };

        if (!selectedFile && finalPhotoUrl.startsWith('/api/uploads/')) {
          await updateEvidencePhotoVisibility(finalPhotoUrl, visibility);
        }

        if (mode === 'lost') {
          await updateLostReport(editingId, {
            itemName,
            category,
            photoUrl: finalPhotoUrl,
            description,
            primaryColor,
            secondaryColors,
            brand,
            material,
            shape,
            distinctiveFeatures: featureList,
            locationName,
            ...coordUpdates,
            incidentAt: isoIncident,
            additionalNotes,
            visibility,
          });
        } else {
          await updateFoundReport(editingId, {
            itemName,
            category,
            photoUrl: finalPhotoUrl,
            description,
            primaryColor,
            secondaryColors,
            brand,
            material,
            shape,
            visibleCharacteristics: featureList,
            locationName,
            ...coordUpdates,
            incidentAt: isoIncident,
            additionalNotes,
            visibility,
          });
        }
        setFormSuccess('Report updated in Cloud Firestore.');
      } else {
        const common = {
          itemName,
          category,
          photoUrl: finalPhotoUrl,
          description,
          primaryColor,
          secondaryColors,
          brand,
          material,
          shape,
          locationName,
          latitude: parsedLat,
          longitude: parsedLng,
          incidentAt: new Date(incidentAt).toISOString(),
          additionalNotes,
          aiAnalysisSummary: aiResult?.description ?? '',
          aiUncertainties: aiResult?.uncertainties ?? [],
          aiAnalyzed: Boolean(aiResult),
          visibility,
          isDemo: false,
        };

        const reportId =
          mode === 'lost'
            ? await createLostReport(profile.uid, profile.displayName, profile.role, {
                ...common,
                distinctiveFeatures: featureList,
              })
            : await createFoundReport(profile.uid, profile.displayName, profile.role, {
                ...common,
                visibleCharacteristics: featureList,
              });

        const prompts = [question1.trim(), question2.trim()].filter(Boolean);
        const answers = [answer1.trim(), answer2.trim()].filter(Boolean);
        if (prompts.length > 0 && prompts.length === answers.length) {
          await saveVerificationQuestionSet({
            reportId,
            reportType: mode,
            creatorId: profile.uid,
            creatorRole: profile.role,
            prompts,
            expectedAnswers: answers,
          });
        }

        setFormSuccess(
          `${mode === 'lost' ? 'Lost' : 'Found'} report saved with unique ID ${reportId}.`,
        );
      }

      resetForm();
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartEdit = (report: LostReport | FoundReport) => {
    setEditingId(report.id);
    setItemName(report.itemName);
    setCategory(report.category);
    setDescription(report.description);
    setPrimaryColor(report.primaryColor ?? '');
    setSecondaryColorsText((report.secondaryColors ?? []).join(', '));
    setBrand(report.brand ?? '');
    setMaterial(report.material ?? '');
    setShape(report.shape ?? '');
    const feats =
      mode === 'lost'
        ? (report as LostReport).distinctiveFeatures ?? []
        : (report as FoundReport).visibleCharacteristics ?? [];
    setFeaturesText(feats.join(', '));
    setLocationName(report.locationName);
    setLatitude(typeof report.latitude === 'number' ? String(report.latitude) : '');
    setLongitude(typeof report.longitude === 'number' ? String(report.longitude) : '');
    setIncludeCoordinates(typeof report.latitude === 'number');
    if (report.incidentAt) {
      const parsedDate = new Date(report.incidentAt);
      if (!Number.isNaN(parsedDate.getTime())) {
        setIncidentAt(parsedDate.toISOString().slice(0, 16));
      }
    }
    setAdditionalNotes(report.additionalNotes ?? '');
    setUploadedPhotoUrl(report.photoUrl ?? '');
    setVisibility(report.visibility);
    setFormSuccess(null);
    setFormError(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleDelete = async (reportId: string) => {
    try {
      if (mode === 'lost') {
        await deleteLostReport(reportId, profile.uid, profile.role);
      } else {
        await deleteFoundReport(reportId, profile.uid, profile.role);
      }
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to delete report.');
    }
  };

  const isLost = mode === 'lost';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-semibold text-white">
            {editingId
              ? `Edit ${isLost ? 'Lost' : 'Found'} Item Report`
              : isLost
                ? 'Report Lost Item'
                : 'Report Found Item'}
          </h2>
          <p className="text-sm text-slate-400 mt-0.5">
            {isLost
              ? 'File physical details and upload a reference photo for Gemini visual extraction and campus matching.'
              : 'Catalog a discovered item safely. Avoid photographing sensitive ID numbers or private card details.'}
          </p>
        </div>
        {editingId && (
          <button
            type="button"
            onClick={resetForm}
            className="px-3.5 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-slate-300 hover:text-white"
          >
            Cancel Editing
          </button>
        )}
      </div>

      <form onSubmit={handleSubmit} className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Left: Gemini Visual Detective Photo Upload Panel */}
        <div className="xl:col-span-5 findora-panel rounded-xl p-6 space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-white flex items-center gap-2">
              <ScanSearch className="w-4 h-4 text-cyan-400" />
              Gemini Visual Detective
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Upload a photograph to extract strictly observable traits. You can review and edit every suggested field before saving.
            </p>
          </div>

          <label
            htmlFor="evidence-photo-input"
            className="block border border-dashed border-slate-700 hover:border-cyan-400/60 rounded-xl p-5 text-center cursor-pointer bg-[#070d1f] transition-colors"
          >
            <Upload className="w-6 h-6 text-cyan-400 mx-auto mb-2" />
            <span className="block text-sm font-medium text-slate-200">
              {selectedFile ? selectedFile.name : 'Choose Evidence Photograph'}
            </span>
            <span className="block text-xs text-slate-500 mt-1">
              JPEG, PNG, or WEBP up to 5 MB · Stored behind authenticated access
            </span>
            <input
              id="evidence-photo-input"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="sr-only"
            />
          </label>

          {(previewUrl || uploadedPhotoUrl) && (
            <div className="space-y-3">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Selected evidence preview"
                  className="w-full h-52 object-cover rounded-lg border border-slate-800"
                />
              ) : (
                <ProtectedImage
                  src={uploadedPhotoUrl}
                  alt="Existing report photograph"
                  className="w-full h-52 object-cover rounded-lg border border-slate-800"
                />
              )}

              {selectedFile && (
                <button
                  type="button"
                  disabled={analyzing}
                  onClick={handleAnalyzeWithGemini}
                  className="w-full py-2.5 px-4 rounded-lg bg-cyan-500 text-slate-950 font-semibold text-sm hover:bg-cyan-400 disabled:opacity-60 transition-colors flex items-center justify-center gap-2"
                >
                  <ScanSearch className="w-4 h-4" />
                  {analyzing ? 'Analyzing Photograph with Gemini...' : 'Analyze Photograph with Gemini'}
                </button>
              )}
            </div>
          )}

          {aiError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{aiError}</span>
            </div>
          )}

          {aiResult && (
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="font-semibold text-cyan-300">AI Visual Observations (Editable)</span>
                <span className="text-slate-500">Gemini Vision</span>
              </div>
              <dl className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <dt className="text-slate-500">Detected Item</dt>
                  <dd className="text-slate-200 font-medium">{aiResult.itemName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Primary Color</dt>
                  <dd className="text-slate-200 font-medium">{aiResult.primaryColor}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Material / Shape</dt>
                  <dd className="text-slate-200">
                    {aiResult.material} · {aiResult.shape}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Visible Brand</dt>
                  <dd className="text-slate-200">{aiResult.visibleBrand ?? 'Not confidently visible'}</dd>
                </div>
              </dl>

              {aiResult.uncertainties.length > 0 && (
                <div className="pt-2 border-t border-slate-800/70 space-y-1">
                  <p className="text-xs font-medium text-amber-300">Recorded Uncertainties</p>
                  <ul className="list-disc list-inside text-xs text-slate-400 space-y-0.5">
                    {aiResult.uncertainties.map((u, idx) => (
                      <li key={idx}>{u}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Right: Structured Report Details Form */}
        <div className="xl:col-span-7 findora-panel rounded-xl p-6 space-y-5">
          {formError && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}
          {formSuccess && (
            <div
              role="status"
              className="p-3.5 rounded-lg bg-emerald-950/60 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{formSuccess}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="report-item-name" className="block text-xs font-medium text-slate-300">
                Item Name *
              </label>
              <input
                id="report-item-name"
                type="text"
                required
                maxLength={VALIDATION_LIMITS.ITEM_NAME_MAX}
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="e.g., Black leather bifold wallet"
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-category" className="block text-xs font-medium text-slate-300">
                Category *
              </label>
              <select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              >
                {ITEM_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-description" className="block text-xs font-medium text-slate-300">
              Description *
            </label>
            <textarea
              id="report-description"
              required
              rows={3}
              maxLength={VALIDATION_LIMITS.DESCRIPTION_MAX}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe appearance, condition, and context without exposing private personal data..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="report-primary-color" className="block text-xs font-medium text-slate-300">
                Primary Color
              </label>
              <input
                id="report-primary-color"
                type="text"
                maxLength={VALIDATION_LIMITS.COLOR_MAX}
                value={primaryColor}
                onChange={(e) => setPrimaryColor(e.target.value)}
                placeholder="Black"
                className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-secondary-colors" className="block text-xs font-medium text-slate-300">
                Secondary Colors (comma-separated)
              </label>
              <input
                id="report-secondary-colors"
                type="text"
                value={secondaryColorsText}
                onChange={(e) => setSecondaryColorsText(e.target.value)}
                placeholder="Brown, Silver"
                className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-brand" className="block text-xs font-medium text-slate-300">
                Brand (if visible)
              </label>
              <input
                id="report-brand"
                type="text"
                maxLength={VALIDATION_LIMITS.BRAND_MAX}
                value={brand}
                onChange={(e) => setBrand(e.target.value)}
                placeholder="Optional"
                className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="report-material" className="block text-xs font-medium text-slate-300">
                Material
              </label>
              <input
                id="report-material"
                type="text"
                maxLength={VALIDATION_LIMITS.MATERIAL_MAX}
                value={material}
                onChange={(e) => setMaterial(e.target.value)}
                placeholder="Leather, brushed aluminum, nylon..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="report-shape" className="block text-xs font-medium text-slate-300">
                Shape / Form Factor
              </label>
              <input
                id="report-shape"
                type="text"
                maxLength={VALIDATION_LIMITS.SHAPE_MAX}
                value={shape}
                onChange={(e) => setShape(e.target.value)}
                placeholder="Rectangular, curved over-ear..."
                className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-features" className="block text-xs font-medium text-slate-300">
              {isLost ? 'Distinctive Features (comma-separated)' : 'Visible Characteristics (comma-separated)'}
            </label>
            <input
              id="report-features"
              type="text"
              value={featuresText}
              onChange={(e) => setFeaturesText(e.target.value)}
              placeholder="Small metallic emblem, blue mountain sticker, scuff on left side..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>

          {/* Location & Coordinates */}
          <div className="pt-3 border-t border-slate-800/80 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label htmlFor="report-landmark" className="block text-xs font-medium text-slate-300">
                  Quick Campus Landmark Preset
                </label>
                <select
                  id="report-landmark"
                  value=""
                  onChange={(e) => handleSelectLandmark(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-slate-200"
                >
                  <option value="">Select known campus location...</option>
                  {CAMPUS_LANDMARKS.map((lm) => (
                    <option key={lm.name} value={lm.name}>
                      {lm.name} ({lm.zone})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-incident-time" className="block text-xs font-medium text-slate-300">
                  {isLost ? 'Last Seen Date & Time *' : 'Found Date & Time *'}
                </label>
                <input
                  id="report-incident-time"
                  type="datetime-local"
                  required
                  value={incidentAt}
                  onChange={(e) => setIncidentAt(e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white font-mono-tabular"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-1 space-y-1.5">
                <label htmlFor="report-location-name" className="block text-xs font-medium text-slate-300">
                  {isLost ? 'Last Seen Location *' : 'Found Location *'}
                </label>
                <input
                  id="report-location-name"
                  type="text"
                  required
                  maxLength={VALIDATION_LIMITS.LOCATION_MAX}
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                  placeholder="Building, room, or plaza"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-lat" className="block text-xs font-medium text-slate-300">
                  Latitude (optional)
                </label>
                <input
                  id="report-lat"
                  type="text"
                  disabled={!includeCoordinates}
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                  placeholder="Leave blank if unknown"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white font-mono-tabular disabled:opacity-50"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="report-lng" className="block text-xs font-medium text-slate-300">
                  Longitude (optional)
                </label>
                <input
                  id="report-lng"
                  type="text"
                  disabled={!includeCoordinates}
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="Leave blank if unknown"
                  className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white font-mono-tabular disabled:opacity-50"
                />
              </div>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-400 cursor-pointer">
              <input
                type="checkbox"
                checked={includeCoordinates}
                onChange={(e) => {
                  setIncludeCoordinates(e.target.checked);
                  if (!e.target.checked) {
                    setLatitude('');
                    setLongitude('');
                  }
                }}
                className="rounded border-slate-700 bg-slate-900 text-cyan-500"
              />
              Pin exact coordinates on the Live Detective Map (uncheck if exact coordinates are unknown)
            </label>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="report-notes" className="block text-xs font-medium text-slate-300">
              Additional Notes
            </label>
            <textarea
              id="report-notes"
              rows={2}
              maxLength={VALIDATION_LIMITS.NOTES_MAX}
              value={additionalNotes}
              onChange={(e) => setAdditionalNotes(e.target.value)}
              placeholder="Optional drop-off desk details or context..."
              className="w-full px-3.5 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-sm text-white"
            />
          </div>

          {/* Private Verification Questions (optional on creation) */}
          {!editingId && (
            <div className="pt-4 border-t border-slate-800/80 space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200">
                <Lock className="w-3.5 h-3.5 text-cyan-400" />
                Optional Private Ownership Verification Challenges
              </div>
              <p className="text-xs text-slate-400">
                Expected answers are stored in an isolated Firestore secret subcollection and are never visible to claimants.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <input
                  type="text"
                  value={question1}
                  onChange={(e) => setQuestion1(e.target.value)}
                  placeholder="Question 1: e.g., Describe hidden inner mark"
                  className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                />
                <input
                  type="text"
                  value={answer1}
                  onChange={(e) => setAnswer1(e.target.value)}
                  placeholder="Private expected answer 1"
                  className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                />
                <input
                  type="text"
                  value={question2}
                  onChange={(e) => setQuestion2(e.target.value)}
                  placeholder="Question 2 (optional)"
                  className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                />
                <input
                  type="text"
                  value={answer2}
                  onChange={(e) => setAnswer2(e.target.value)}
                  placeholder="Private expected answer 2 (optional)"
                  className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-white"
                />
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <select
              aria-label="Report visibility"
              value={visibility}
              onChange={(e) => setVisibility(e.target.value as 'campus' | 'private')}
              className="px-3 py-2 rounded-lg bg-[#070d1f] border border-slate-700/80 text-xs text-slate-300"
            >
              <option value="campus">Campus Directory Visible (Recommended)</option>
              <option value="private">Private (Only Reporter &amp; Authorized Staff)</option>
            </select>

            <button
              type="submit"
              disabled={submitting}
              className={`px-6 py-2.5 rounded-lg font-semibold text-sm transition-colors ${
                isLost
                  ? 'bg-[#EF233C] text-white hover:bg-rose-500'
                  : 'bg-cyan-500 text-slate-950 hover:bg-cyan-400'
              } disabled:opacity-60`}
            >
              {submitting
                ? 'Saving Report...'
                : editingId
                  ? 'Save Changes'
                  : isLost
                    ? 'Submit Lost Report'
                    : 'Submit Found Report'}
            </button>
          </div>
        </div>
      </form>

      {/* Existing Reports Directory Table */}
      <div className="findora-panel rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800/80 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-white">
            Recorded {isLost ? 'Lost' : 'Found'} Reports ({reports.length})
          </h3>
        </div>
        {reports.length === 0 ? (
          <p className="p-6 text-sm text-slate-400">
            No {mode} reports stored yet. Use the form above to record the first item.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-800/80 text-xs text-slate-400">
                  <th className="py-3 px-4 font-medium">Code</th>
                  <th className="py-3 px-4 font-medium">Item</th>
                  <th className="py-3 px-4 font-medium">Category</th>
                  <th className="py-3 px-4 font-medium">Location</th>
                  <th className="py-3 px-4 font-medium">Date</th>
                  <th className="py-3 px-4 font-medium">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {reports.map((report) => {
                  const canModify =
                    (report.reporterId === profile.uid || profile.role === 'admin') &&
                    report.status !== 'recovered';
                  return (
                    <tr key={report.id} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono-tabular text-xs text-cyan-400 whitespace-nowrap">
                        {report.reportCode}
                        {report.isDemo ? ' · Demo' : ''}
                      </td>
                      <td className="py-3 px-4 text-slate-100 font-medium max-w-[220px] truncate">
                        {report.itemName}
                      </td>
                      <td className="py-3 px-4 text-slate-300 whitespace-nowrap">{report.category}</td>
                      <td className="py-3 px-4 text-slate-300 max-w-[180px] truncate">
                        {report.locationName}
                      </td>
                      <td className="py-3 px-4 font-mono-tabular text-xs text-slate-400 whitespace-nowrap">
                        {formatTimestamp(report.incidentAt)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-300 capitalize whitespace-nowrap">
                        {report.status.replace(/_/g, ' ')}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onOpenDossier({ reportId: report.id, sourceType: mode })}
                            className="p-1.5 rounded-md text-slate-400 hover:text-cyan-300"
                            aria-label={`Open dossier for ${report.itemName}`}
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          {canModify && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleStartEdit(report)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-amber-300"
                                aria-label={`Edit ${report.itemName}`}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(report.id)}
                                className="p-1.5 rounded-md text-slate-400 hover:text-rose-400"
                                aria-label={`Delete ${report.itemName}`}
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
