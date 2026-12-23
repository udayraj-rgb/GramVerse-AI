import React, { useState, useEffect } from 'react';
import { Household, Scheme, Village, CasteCategory } from '../../types';
import { storageService } from '../../services/storageService';
import { AiService } from '../../services/aiService';
import { MOCK_SCHEMES } from '../../data/mockData';
import { useLanguage } from '../../context/LanguageContext';
import {
  Users,
  Search,
  Filter,
  CheckCircle2,
  XCircle,
  Droplets,
  Home,
  Sparkles,
  Pencil,
  Trash2,
  X,
  Plus,
  AlertTriangle,
  Save,
  Check,
  Zap,
  Wheat
} from 'lucide-react';

interface HouseholdRegistryProps {
  village: Village;
}

export const HouseholdRegistry: React.FC<HouseholdRegistryProps> = ({ village }) => {
  const { t } = useLanguage();

  // Strictly filter households to the current village
  const [households, setHouseholds] = useState<Household[]>(() =>
    storageService.getHouseholds().filter(h => h.villageId === village.id)
  );
  const [search, setSearch] = useState('');
  const [rationFilter, setRationFilter] = useState('all');
  const [waterFilter, setWaterFilter] = useState('all');
  const [casteFilter, setCasteFilter] = useState('all');

  // Modal states for Update & Delete & Add
  const [editingHousehold, setEditingHousehold] = useState<Household | null>(null);
  const [deletingHousehold, setDeletingHousehold] = useState<Household | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'danger' | 'info' } | null>(null);

  // Form State for Editing / Creating
  const [formData, setFormData] = useState({
    headName: '',
    aadhaarLastFour: '',
    familySize: 4,
    annualIncome: 65000,
    casteCategory: 'OBC' as CasteCategory,
    rationCardType: 'BPL' as 'BPL' | 'AAY' | 'APL' | 'None',
    landHoldingAcres: 1.5,
    drinkingWaterSource: 'Public Handpump' as 'Tap Connection' | 'Public Handpump' | 'Open Well' | 'Tanker',
    hasSanitationToilet: true,
    hasElectricity: true,
    isKisanRegistered: true,
  });

  const showToast = (text: string, type: 'success' | 'danger' | 'info' = 'success') => {
    setToastMessage({ text, type });
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  useEffect(() => {
    const handleSync = () => {
      setHouseholds(storageService.getHouseholds().filter(h => h.villageId === village.id));
    };
    handleSync();
    window.addEventListener('gramverse-storage-change', handleSync);
    return () => window.removeEventListener('gramverse-storage-change', handleSync);
  }, [village.id]);

  const filtered = households.filter(h => {
    if (h.villageId && h.villageId !== village.id) return false;
    if (rationFilter !== 'all' && h.rationCardType !== rationFilter) return false;
    if (waterFilter !== 'all' && h.drinkingWaterSource !== waterFilter) return false;
    if (casteFilter !== 'all' && h.casteCategory !== casteFilter) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        h.headName.toLowerCase().includes(q) ||
        h.aadhaarLastFour.includes(q) ||
        h.casteCategory.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getSchemeName = (id: string) => {
    return MOCK_SCHEMES.find(s => s.id === id)?.shortCode || id;
  };

  // Open Edit Modal
  const handleOpenEdit = (hh: Household) => {
    setEditingHousehold(hh);
    setFormData({
      headName: hh.headName,
      aadhaarLastFour: hh.aadhaarLastFour,
      familySize: hh.familySize,
      annualIncome: hh.annualIncome,
      casteCategory: hh.casteCategory,
      rationCardType: hh.rationCardType,
      landHoldingAcres: hh.landHoldingAcres,
      drinkingWaterSource: hh.drinkingWaterSource,
      hasSanitationToilet: hh.hasSanitationToilet,
      hasElectricity: hh.hasElectricity,
      isKisanRegistered: hh.isKisanRegistered,
    });
  };

  // Save Edit Action
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingHousehold) return;

    // Recalculate welfare scheme entitlements with AiService
    const matchResult = AiService.matchSchemes({
      headName: formData.headName,
      annualIncome: Number(formData.annualIncome),
      landHoldingAcres: Number(formData.landHoldingAcres),
      isKisanRegistered: formData.isKisanRegistered,
      hasSanitationToilet: formData.hasSanitationToilet,
      hasElectricity: formData.hasElectricity,
      casteCategory: formData.casteCategory,
      rationCardType: formData.rationCardType,
    });

    const updated: Household = {
      ...editingHousehold,
      headName: formData.headName.trim() || editingHousehold.headName,
      aadhaarLastFour: formData.aadhaarLastFour.trim().slice(-4) || editingHousehold.aadhaarLastFour,
      familySize: Math.max(1, Number(formData.familySize) || 1),
      annualIncome: Math.max(0, Number(formData.annualIncome) || 0),
      casteCategory: formData.casteCategory,
      rationCardType: formData.rationCardType,
      landHoldingAcres: Math.max(0, Number(formData.landHoldingAcres) || 0),
      drinkingWaterSource: formData.drinkingWaterSource,
      hasSanitationToilet: Boolean(formData.hasSanitationToilet),
      hasElectricity: Boolean(formData.hasElectricity),
      isKisanRegistered: Boolean(formData.isKisanRegistered),
      matchedSchemeIds: matchResult.eligible.map(e => e.scheme.id),
    };

    if (await storageService.updateHousehold(updated) === false) return;
    setEditingHousehold(null);
    showToast(`Citizen profile for "${updated.headName}" updated successfully with ${updated.matchedSchemeIds.length} matched welfare schemes.`, 'success');
  };

  // Open Delete Dialog
  const handleOpenDelete = (hh: Household) => {
    setDeletingHousehold(hh);
  };

  // Confirm Delete Action
  const handleConfirmDelete = async () => {
    if (!deletingHousehold) return;
    const citizenName = deletingHousehold.headName;
    if (await storageService.deleteHousehold(deletingHousehold.id) === false) return;
    setDeletingHousehold(null);
    showToast(`Citizen record for "${citizenName}" was permanently removed from ${village.name} Panchayat registry.`, 'danger');
  };

  // Open Add Modal
  const handleOpenAdd = () => {
    setFormData({
      headName: '',
      aadhaarLastFour: storageService.isLive() ? '' : Math.floor(1000 + Math.random() * 9000).toString(),
      familySize: 4,
      annualIncome: 55000,
      casteCategory: 'OBC',
      rationCardType: 'BPL',
      landHoldingAcres: 1.0,
      drinkingWaterSource: 'Public Handpump',
      hasSanitationToilet: false,
      hasElectricity: true,
      isKisanRegistered: true,
    });
    setIsAddModalOpen(true);
  };

  // Save Add Action
  const handleSaveAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.headName.trim()) return;

    const matchResult = AiService.matchSchemes({
      headName: formData.headName,
      annualIncome: Number(formData.annualIncome),
      landHoldingAcres: Number(formData.landHoldingAcres),
      isKisanRegistered: formData.isKisanRegistered,
      hasSanitationToilet: formData.hasSanitationToilet,
      hasElectricity: formData.hasElectricity,
      casteCategory: formData.casteCategory,
      rationCardType: formData.rationCardType,
    });

    const newHh: Household = {
      id: `hh_${village.id.replace('vil_', '')}_${Date.now().toString().slice(-4)}`,
      villageId: village.id,
      villageName: village.name,
      headName: formData.headName.trim(),
      aadhaarLastFour: formData.aadhaarLastFour.trim().slice(-4) || (storageService.isLive() ? '' : '9999'),
      familySize: Math.max(1, Number(formData.familySize) || 1),
      annualIncome: Math.max(0, Number(formData.annualIncome) || 0),
      casteCategory: formData.casteCategory,
      rationCardType: formData.rationCardType,
      landHoldingAcres: Math.max(0, Number(formData.landHoldingAcres) || 0),
      drinkingWaterSource: formData.drinkingWaterSource,
      hasSanitationToilet: Boolean(formData.hasSanitationToilet),
      hasElectricity: Boolean(formData.hasElectricity),
      isKisanRegistered: Boolean(formData.isKisanRegistered),
      matchedSchemeIds: matchResult.eligible.map(e => e.scheme.id),
      surveyedAt: new Date().toISOString(),
      volunteerName: 'Gram Panchayat Secretary',
      location: {
        lat: village.center[0] + (storageService.isLive() ? 0 : (Math.random() - 0.5) * 0.005),
        lng: village.center[1] + (storageService.isLive() ? 0 : (Math.random() - 0.5) * 0.005),
      }
    };

    if (await storageService.addHousehold(newHh) === false) return;
    setIsAddModalOpen(false);
    showToast(`New citizen "${newHh.headName}" successfully enrolled in ${village.name} Family Registry.`, 'success');
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMessage && (
        <div className={`p-4 rounded-2xl flex items-center justify-between text-xs font-semibold shadow-md border transition animate-fade-in ${
          toastMessage.type === 'success'
            ? 'bg-emerald-50 text-emerald-900 border-emerald-200'
            : toastMessage.type === 'danger'
            ? 'bg-rose-50 text-rose-900 border-rose-200'
            : 'bg-sky-50 text-sky-900 border-sky-200'
        }`}>
          <div className="flex items-center gap-2">
            {toastMessage.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
            {toastMessage.type === 'danger' && <Trash2 className="w-4 h-4 text-rose-600 shrink-0" />}
            {toastMessage.type === 'info' && <Sparkles className="w-4 h-4 text-sky-600 shrink-0" />}
            <span>{toastMessage.text}</span>
          </div>
          <button
            onClick={() => setToastMessage(null)}
            className="text-slate-400 hover:text-slate-600 ml-3"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            <h2 className="text-lg font-bold text-slate-900">Gram Panchayat Household Registry</h2>
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
              {village.name} GP
            </span>
          </div>
          <p className="text-xs text-slate-500">
            Socioeconomic demographic data, SECC parameters, and rule-based scheme entitlement status for <strong className="text-slate-700">{village.name}</strong>.
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <div className="flex items-center gap-1.5 text-xs bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl">
            <span className="text-slate-500">{village.name}:</span>
            <span className="font-bold text-emerald-700">
              {households.length} Households
            </span>
          </div>

          <button
            type="button"
            onClick={handleOpenAdd}
            className="inline-flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold px-3.5 py-1.5 rounded-xl shadow-xs transition"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Enroll Citizen</span>
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Head of Family or last 4 digits of Aadhaar..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-slate-400" />
            <select
              value={rationFilter}
              onChange={e => setRationFilter(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 font-medium text-slate-700 outline-hidden"
            >
              <option value="all">All Ration Cards</option>
              <option value="BPL">BPL (Below Poverty Line)</option>
              <option value="AAY">AAY (Antyodaya Anna Yojana)</option>
              <option value="APL">APL (Above Poverty Line)</option>
            </select>
          </div>

          <select
            value={waterFilter}
            onChange={e => setWaterFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 font-medium text-slate-700 outline-hidden"
          >
            <option value="all">All Water Sources</option>
            <option value="Tap Connection">Tap Connection (JJM)</option>
            <option value="Public Handpump">Public Handpump</option>
            <option value="Open Well">Open Well</option>
          </select>

          <select
            value={casteFilter}
            onChange={e => setCasteFilter(e.target.value)}
            className="bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-2 font-medium text-slate-700 outline-hidden"
          >
            <option value="all">{t('caste.all', 'All Castes')}</option>
            <option value="General">{t('caste.general', 'General')}</option>
            <option value="General (EWS)">{t('caste.general_ews', 'General (EWS)')}</option>
            <option value="OBC">{t('caste.obc', 'OBC')}</option>
            <option value="SC">{t('caste.sc', 'SC')}</option>
            <option value="ST">{t('caste.st', 'ST')}</option>
          </select>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden w-full">
        <div className="overflow-x-auto scrollbar-thin scrollbar-thumb-slate-300">
          <table className="w-full text-xs text-left min-w-[1150px]">
            <thead className="bg-slate-50 text-slate-500 uppercase font-semibold border-b border-slate-100 text-[11px]">
              <tr>
                <th className="px-4 py-3 min-w-[200px]">Citizen / Head of Family</th>
                <th className="px-3.5 py-3 min-w-[120px]">Family & Caste</th>
                <th className="px-3.5 py-3 min-w-[130px]">Income & Ration</th>
                <th className="px-3 py-3 min-w-[110px]">Landholding</th>
                <th className="px-3 py-3 min-w-[130px]">Drinking Water</th>
                <th className="px-3 py-3 min-w-[130px]">Toilet / SBM</th>
                <th className="px-3.5 py-3 min-w-[180px]">Matched Schemes</th>
                <th className="px-4 py-3 text-center sticky right-0 bg-slate-50 z-20 border-l border-slate-200/90 shadow-[-6px_0_12px_-3px_rgba(0,0,0,0.08)] min-w-[210px] w-[210px]">
                  <span className="font-bold text-slate-700 tracking-wider">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-slate-400">
                    <p className="font-semibold text-slate-600">No citizen records found in {village.name}</p>
                    <p className="text-slate-400 mt-0.5">Try clearing filters or click &quot;Enroll Citizen&quot; above to add a new household record.</p>
                  </td>
                </tr>
              ) : (
                filtered.map(hh => (
                  <tr key={hh.id} className="hover:bg-slate-50/70 transition group">
                    <td className="px-4 py-3 font-medium text-slate-900">
                      <div className="font-bold text-slate-900 text-sm">{hh.headName}</div>
                      <div className="flex items-center gap-1.5 text-[10px] text-slate-400 font-mono mt-0.5">
                        <span>XXXX-XXXX-{hh.aadhaarLastFour}</span>
                        <span>•</span>
                        <span>ID: {hh.id}</span>
                      </div>
                    </td>
                    <td className="px-3.5 py-3 text-slate-700">
                      <div>{hh.familySize} Members</div>
                      <span className="font-semibold text-slate-800 text-[11px]">{hh.casteCategory}</span>
                    </td>
                    <td className="px-3.5 py-3 font-medium text-slate-900">
                      <div>₹{hh.annualIncome.toLocaleString('en-IN')}/yr</div>
                      <span className="inline-block mt-0.5 px-1.5 py-0.2 rounded text-[10px] text-slate-500 bg-slate-100 font-semibold uppercase">
                        {hh.rationCardType} Card
                      </span>
                    </td>
                    <td className="px-3 py-3 text-slate-700">
                      {hh.landHoldingAcres > 0 ? `${hh.landHoldingAcres} Acres` : 'Landless'}
                    </td>
                    <td className="px-3 py-3">
                      <span className={`inline-flex items-center gap-1 font-medium ${
                        hh.drinkingWaterSource === 'Tap Connection' ? 'text-emerald-700' : 'text-amber-700'
                      }`}>
                        <Droplets className="w-3 h-3" /> {hh.drinkingWaterSource}
                      </span>
                    </td>
                    <td className="px-3 py-3">
                      {hh.hasSanitationToilet ? (
                        <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Pucca Toilet
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-rose-700 font-semibold text-[11px]">
                          <XCircle className="w-3.5 h-3.5 text-rose-500" /> Needs SBM
                        </span>
                      )}
                    </td>
                    <td className="px-3.5 py-3">
                      <div className="flex flex-wrap items-center gap-1 max-w-[200px]">
                        {hh.matchedSchemeIds.slice(0, 3).map(sid => (
                          <span
                            key={sid}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200"
                          >
                            {getSchemeName(sid)}
                          </span>
                        ))}
                        {hh.matchedSchemeIds.length > 3 && (
                          <span
                            title={hh.matchedSchemeIds.slice(3).map(getSchemeName).join(', ')}
                            className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200 cursor-help"
                          >
                            +{hh.matchedSchemeIds.length - 3} more
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-center sticky right-0 bg-white group-hover:bg-slate-50 z-10 border-l border-slate-100 shadow-[-6px_0_12px_-3px_rgba(0,0,0,0.08)] whitespace-nowrap min-w-[210px] w-[210px]">
                      <div className="flex items-center justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleOpenEdit(hh)}
                          title={`Update details for ${hh.headName}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg shadow-2xs transition cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5 text-sky-600" />
                          <span>Update</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenDelete(hh)}
                          title={`Delete record of ${hh.headName}`}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg shadow-2xs transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                          <span>Delete</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Update Citizen Modal */}
      {editingHousehold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Update Citizen & Household Profile</h3>
                <p className="text-xs text-slate-500">
                  Editing record for <strong className="text-slate-800">{editingHousehold.headName}</strong> • {village.name} GP
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingHousehold(null)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Head of Family / Citizen Name *</label>
                  <input
                    type="text"
                    required
                    value={formData.headName}
                    onChange={e => setFormData({ ...formData, headName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden font-medium text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Aadhaar (Last 4 Digits) *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    pattern="[0-9]{4}"
                    value={formData.aadhaarLastFour}
                    onChange={e => setFormData({ ...formData, aadhaarLastFour: e.target.value.replace(/\D/g, '') })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Family Size (Total Members)</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    required
                    value={formData.familySize}
                    onChange={e => setFormData({ ...formData, familySize: parseInt(e.target.value, 10) || 1 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Annual Income (₹ per year)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={formData.annualIncome}
                    onChange={e => setFormData({ ...formData, annualIncome: parseInt(e.target.value, 10) || 0 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Caste Category</label>
                  <select
                    value={formData.casteCategory}
                    onChange={e => setFormData({ ...formData, casteCategory: e.target.value as CasteCategory })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="General">General</option>
                    <option value="General (EWS)">General (EWS)</option>
                    <option value="OBC">OBC</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ration Card Category</label>
                  <select
                    value={formData.rationCardType}
                    onChange={e => setFormData({ ...formData, rationCardType: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="BPL">BPL (Below Poverty Line)</option>
                    <option value="AAY">AAY (Antyodaya Anna Yojana)</option>
                    <option value="APL">APL (Above Poverty Line)</option>
                    <option value="None">None</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Agricultural Landholding (Acres)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    required
                    value={formData.landHoldingAcres}
                    onChange={e => setFormData({ ...formData, landHoldingAcres: parseFloat(e.target.value) || 0 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Primary Drinking Water Source</label>
                  <select
                    value={formData.drinkingWaterSource}
                    onChange={e => setFormData({ ...formData, drinkingWaterSource: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="Tap Connection">Tap Connection (Jal Jeevan Mission)</option>
                    <option value="Public Handpump">Public Handpump</option>
                    <option value="Open Well">Open Well</option>
                    <option value="Tanker">Tanker</option>
                  </select>
                </div>
              </div>

              {/* Toggles for Amenities */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <span className="font-semibold text-slate-800 block text-xs">Infrastructure & Scheme Checklist</span>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.hasSanitationToilet}
                      onChange={e => setFormData({ ...formData, hasSanitationToilet: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">Has Pucca Toilet (SBM)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.hasElectricity}
                      onChange={e => setFormData({ ...formData, hasElectricity: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">Electricity (Saubhagya)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.isKisanRegistered}
                      onChange={e => setFormData({ ...formData, isKisanRegistered: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">PM-Kisan Registered</span>
                  </label>
                </div>

                <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 bg-emerald-50/70 p-2 rounded-lg border border-emerald-100">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  <span>Rule-based AI Scheme Matching engine will automatically update welfare entitlements upon saving.</span>
                </div>
              </div>

              {/* Actions */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setEditingHousehold(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-xs transition"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Save Changes</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Enroll New Citizen Modal */}
      {isAddModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl border border-slate-200 max-h-[90vh] overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-900">Enroll New Citizen / Family</h3>
                <p className="text-xs text-slate-500">
                  Register a new household under <strong className="text-slate-800">{village.name}</strong> Gram Panchayat
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsAddModalOpen(false)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAdd} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Head of Family / Citizen Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Shyam Lal Ahirwar"
                    value={formData.headName}
                    onChange={e => setFormData({ ...formData, headName: e.target.value })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden font-medium text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Aadhaar (Last 4 Digits) *</label>
                  <input
                    type="text"
                    required
                    maxLength={4}
                    pattern="[0-9]{4}"
                    value={formData.aadhaarLastFour}
                    onChange={e => setFormData({ ...formData, aadhaarLastFour: e.target.value.replace(/\D/g, '') })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden font-mono text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Family Size</label>
                  <input
                    type="number"
                    min={1}
                    max={25}
                    required
                    value={formData.familySize}
                    onChange={e => setFormData({ ...formData, familySize: parseInt(e.target.value, 10) || 1 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Annual Household Income (₹)</label>
                  <input
                    type="number"
                    min={0}
                    step={1000}
                    required
                    value={formData.annualIncome}
                    onChange={e => setFormData({ ...formData, annualIncome: parseInt(e.target.value, 10) || 0 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Caste Category</label>
                  <select
                    value={formData.casteCategory}
                    onChange={e => setFormData({ ...formData, casteCategory: e.target.value as CasteCategory })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="General">General</option>
                    <option value="General (EWS)">General (EWS)</option>
                    <option value="OBC">OBC</option>
                    <option value="SC">SC</option>
                    <option value="ST">ST</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Ration Card</label>
                  <select
                    value={formData.rationCardType}
                    onChange={e => setFormData({ ...formData, rationCardType: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="BPL">BPL (Below Poverty Line)</option>
                    <option value="AAY">AAY (Antyodaya Anna Yojana)</option>
                    <option value="APL">APL (Above Poverty Line)</option>
                    <option value="None">None</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Landholding (Acres)</label>
                  <input
                    type="number"
                    min={0}
                    step={0.1}
                    required
                    value={formData.landHoldingAcres}
                    onChange={e => setFormData({ ...formData, landHoldingAcres: parseFloat(e.target.value) || 0 })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Water Source</label>
                  <select
                    value={formData.drinkingWaterSource}
                    onChange={e => setFormData({ ...formData, drinkingWaterSource: e.target.value as any })}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-2 focus:ring-emerald-500 outline-hidden text-slate-900 font-medium"
                  >
                    <option value="Tap Connection">Tap Connection (JJM)</option>
                    <option value="Public Handpump">Public Handpump</option>
                    <option value="Open Well">Open Well</option>
                    <option value="Tanker">Tanker</option>
                  </select>
                </div>
              </div>

              {/* Toggles */}
              <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.hasSanitationToilet}
                      onChange={e => setFormData({ ...formData, hasSanitationToilet: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">Has Toilet (SBM)</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.hasElectricity}
                      onChange={e => setFormData({ ...formData, hasElectricity: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">Electricity Available</span>
                  </label>

                  <label className="flex items-center gap-2 cursor-pointer bg-white p-2.5 rounded-lg border border-slate-200 hover:border-slate-300">
                    <input
                      type="checkbox"
                      checked={formData.isKisanRegistered}
                      onChange={e => setFormData({ ...formData, isKisanRegistered: e.target.checked })}
                      className="w-4 h-4 rounded text-emerald-600 accent-emerald-600"
                    />
                    <span className="text-[11px] font-medium text-slate-700">PM-Kisan Registered</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setIsAddModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-bold shadow-xs transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Enroll in Registry</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deletingHousehold && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-fade-in">
          <div className="bg-white rounded-2xl max-w-md w-full p-6 shadow-2xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Remove Citizen Record?</h3>
                <p className="text-xs text-slate-500 leading-relaxed">
                  Are you sure you want to permanently delete the household file of <strong className="text-slate-800">{deletingHousehold.headName}</strong> (Aadhaar: XXXX-XXXX-{deletingHousehold.aadhaarLastFour}) from <strong className="text-slate-800">{village.name}</strong> Gram Panchayat?
                </p>
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-100 p-3 rounded-xl text-rose-800 text-[11px]">
              ⚠️ <strong>Warning:</strong> This action will delete the socioeconomic survey profile and remove all associated welfare scheme matches ({deletingHousehold.matchedSchemeIds.length} schemes).
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setDeletingHousehold(null)}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 font-semibold text-xs"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Record</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
