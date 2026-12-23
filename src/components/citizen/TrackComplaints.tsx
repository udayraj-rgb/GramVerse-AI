import React, { useState, useEffect } from 'react';
import { Complaint, Village } from '../../types';
import { storageService } from '../../services/storageService';
import {
  Clock,
  Eye,
  Wrench,
  CheckCircle2,
  AlertCircle,
  MapPin,
  Sparkles,
  User,
  Landmark,
  FilePlus,
  Search,
  Check,
  ShieldCheck,
  Building2,
  Info
} from 'lucide-react';

interface TrackComplaintsProps {
  village: Village;
  onNavigate?: (tab: string) => void;
}

export const TrackComplaints: React.FC<TrackComplaintsProps> = ({ village, onNavigate }) => {
  const [allComplaints, setAllComplaints] = useState<Complaint[]>(() => storageService.getComplaints());
  const [activeTab, setActiveTab] = useState<'individual' | 'panchayat_works'>('individual');
  const [searchQuery, setSearchQuery] = useState('');

  const session = storageService.getAuthSession();
  const currentCitizenName = session?.user?.name || 'Rameshwar Lal Gurjar';
  const currentCitizenId = session?.user?.id || 'usr_citizen_01';
  const currentCitizenPhone = session?.user?.phone || '+91 97850 77889';
  const currentAadhaar = session?.user?.aadharNumber || '9823-4512-7890';

  useEffect(() => {
    const handleSync = () => {
      setAllComplaints(storageService.getComplaints());
    };
    window.addEventListener('gramverse-storage-change', handleSync);
    return () => window.removeEventListener('gramverse-storage-change', handleSync);
  }, []);

  // Helper to determine if an item is a Gram Panchayat civic development project vs individual citizen grievance
  const isGramPanchayatDevelopment = (c: Complaint): boolean => {
    if (storageService.isLive()) return c.citizenId.startsWith('panch_');
    return (
      c.id.startsWith('prop_') ||
      c.citizenId?.startsWith('panch_') ||
      Boolean(c.citizenName?.toLowerCase().includes('gram sabha')) ||
      Boolean(c.citizenName?.toLowerCase().includes('panchayat')) ||
      c.citizenPhone === 'Panchayat Approved' ||
      c.citizenPhone === 'Panchayat Resolution'
    );
  };

  // 1. STRICT INDIVIDUAL COMPLAINTS: Only personal citizen grievances belonging to this user
  const individualComplaints = allComplaints.filter(c => {
    if (c.villageId !== village.id) return false;
    // CRITICAL: Gram Panchayat development proposals/issues MUST NOT appear in individual track complaints
    if (isGramPanchayatDevelopment(c)) return false;

    // Matches logged-in citizen identity
    const isMine =
      c.citizenId === currentCitizenId ||
      c.citizenId === 'usr_citizen_01' || // Default demo citizen ID
      c.citizenName.toLowerCase() === currentCitizenName.toLowerCase() ||
      (c.citizenPhone && c.citizenPhone === currentCitizenPhone);

    if (!isMine) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.location.landmark.toLowerCase().includes(q)
      );
    }
    return true;
  });

  // 2. GRAM PANCHAYAT CIVIC & DEVELOPMENT PROPOSALS: Public village-wide works (segregated)
  const panchayatWorks = allComplaints.filter(c => {
    if (c.villageId !== village.id) return false;
    if (!isGramPanchayatDevelopment(c)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      return (
        c.id.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.description.toLowerCase().includes(q) ||
        c.location.landmark.toLowerCase().includes(q)
      );
    }
    return true;
  });

  const getStatusStep = (status: Complaint['status']) => {
    switch (status) {
      case 'Submitted': return 1;
      case 'In Review': return 2;
      case 'Work Order': return 3;
      case 'Resolved': return 4;
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header Banner */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 text-xs font-semibold mb-1.5 border border-emerald-200">
              <User className="w-3.5 h-3.5 text-emerald-600" /> Individual Grievance Tracking
            </div>
            <h2 className="text-xl font-black text-slate-900 tracking-tight">
              Track My Personal Grievances
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Strictly tracking individual civic issues lodged by you in <strong>{village.name}</strong>. Gram Panchayat development projects are separated.
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-right self-start sm:self-auto shrink-0">
            <div className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">Applicant Profile</div>
            <div className="text-xs font-bold text-slate-900">{currentCitizenName}</div>
            <div className="text-[10px] text-slate-500 font-mono">{storageService.isLive() ? session?.user.email : "Aadhaar: " + currentAadhaar}</div>
          </div>
        </div>

        {/* Search & Filter Row */}
        <div className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by Grievance ID (#cmp_...), category, or landmark..."
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
          />
        </div>

        {/* Clear Category Separation Tabs */}
        <div className="flex items-center gap-2 border-t border-slate-100 pt-3 flex-wrap">
          <button
            type="button"
            onClick={() => setActiveTab('individual')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'individual'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <User className="w-3.5 h-3.5" />
            <span>My Individual Grievances ({individualComplaints.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('panchayat_works')}
            className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 cursor-pointer ${
              activeTab === 'panchayat_works'
                ? 'bg-indigo-900 text-white shadow-xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>Gram Panchayat Public Works & GPDP Notices ({panchayatWorks.length})</span>
          </button>
        </div>
      </div>

      {/* TAB 1: INDIVIDUAL CITIZEN COMPLAINTS (DEFAULT) */}
      {activeTab === 'individual' && (
        <div className="space-y-4">
          {individualComplaints.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 shadow-2xs space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto border border-emerald-100">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="font-bold text-sm text-slate-800">No Individual Grievances Found</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  You do not have any pending individual complaints in {village.name}. Gram Panchayat development proposals are kept separate.
                </p>
              </div>
              {onNavigate && (
                <button
                  type="button"
                  onClick={() => onNavigate('submit')}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs transition cursor-pointer"
                >
                  <FilePlus className="w-4 h-4" />
                  <span>Lodge an Individual Grievance</span>
                </button>
              )}
            </div>
          ) : (
            individualComplaints.map(cmp => {
              const step = getStatusStep(cmp.status);

              return (
                <div key={cmp.id} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-4 hover:border-emerald-200 transition">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-slate-700 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                        #{cmp.id}
                      </span>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                        {cmp.category}
                      </span>
                      <span className="text-[10px] text-slate-500 font-semibold bg-slate-100 px-2 py-0.5 rounded">
                        Individual Grievance
                      </span>
                      <span className="text-xs text-slate-400">
                        {new Date(cmp.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                      </span>
                    </div>

                    <div className="text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{cmp.location.landmark}</span>
                    </div>
                  </div>

                  <div>
                    <h3 className="font-bold text-sm text-slate-900 mb-1">{cmp.title}</h3>
                    <p className="text-xs text-slate-600 leading-relaxed">{cmp.description}</p>
                  </div>

                  {cmp.voiceUrl && <audio aria-label="Your voice note" controls className="w-full" src={cmp.voiceUrl} />}
                  {/* Progress Steps Timeline */}
                  <div className="pt-2">
                    <div className="grid grid-cols-4 gap-2 text-center text-[11px] font-medium text-slate-600 relative">
                      {/* Step 1: Submitted */}
                      <div className={`p-2 rounded-xl border flex flex-col items-center gap-1 ${
                        step >= 1 ? 'bg-emerald-50 border-emerald-300 text-emerald-900 font-bold' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <Clock className="w-4 h-4 text-emerald-600" />
                        <span>1. Lodged</span>
                      </div>

                      {/* Step 2: In Review */}
                      <div className={`p-2 rounded-xl border flex flex-col items-center gap-1 ${
                        step >= 2 ? 'bg-sky-50 border-sky-300 text-sky-900 font-bold' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <Eye className="w-4 h-4 text-sky-600" />
                        <span>2. In Review</span>
                      </div>

                      {/* Step 3: Work Order */}
                      <div className={`p-2 rounded-xl border flex flex-col items-center gap-1 ${
                        step >= 3 ? 'bg-indigo-50 border-indigo-300 text-indigo-900 font-bold' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <Wrench className="w-4 h-4 text-indigo-600" />
                        <span>3. Work Order</span>
                      </div>

                      {/* Step 4: Resolved */}
                      <div className={`p-2 rounded-xl border flex flex-col items-center gap-1 ${
                        step >= 4 ? 'bg-emerald-600 border-emerald-600 text-white font-bold' : 'bg-slate-50 border-slate-200 text-slate-400'
                      }`}>
                        <CheckCircle2 className={`w-4 h-4 ${step >= 4 ? 'text-white' : 'text-slate-400'}`} />
                        <span>4. Resolved</span>
                      </div>
                    </div>
                  </div>

                  {/* AI Categorization Details & Remarks */}
                  <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="flex items-center gap-1.5 font-semibold text-slate-700">
                        <Sparkles className="w-3.5 h-3.5 text-emerald-600" /> AI Classification:
                      </span>
                      <span className="font-mono text-emerald-700 font-bold">
                        {cmp.aiOutput.predictedCategory} ({(cmp.aiOutput.confidence * 100).toFixed(0)}%)
                      </span>
                    </div>

                    {cmp.panchayatRemarks && (
                      <div className="bg-white p-2.5 rounded-lg border border-slate-200 text-slate-700">
                        <strong className="text-slate-900">Official Panchayat Action:</strong> {cmp.panchayatRemarks}
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* TAB 2: GRAM PANCHAYAT PUBLIC WORKS & DEVELOPMENT NOTICES */}
      {activeTab === 'panchayat_works' && (
        <div className="space-y-4">
          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4 text-xs text-indigo-900 flex items-start gap-3">
            <Info className="w-5 h-5 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold">Public Transparency Notice:</strong> These are village-wide civic infrastructure proposals sanctioned by the <strong>{village.name} Gram Panchayat / Gram Sabha</strong> (e.g. Solar streetlights, community borewells, road paving). They are displayed here for public audit and do not represent individual private grievances.
            </div>
          </div>

          {panchayatWorks.length === 0 ? (
            <div className="bg-white rounded-2xl p-10 text-center border border-slate-200 text-slate-500 text-xs">
              No civic development works are currently scheduled for {village.name}.
            </div>
          ) : (
            panchayatWorks.map(pw => (
              <div key={pw.id} className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs space-y-3 border-l-4 border-l-indigo-600">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center gap-1">
                      <Landmark className="w-3 h-3" /> Gram Sabha Resolution
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-700">
                      Sector: {pw.category}
                    </span>
                    <span className="text-xs text-slate-400">
                      Sanctioned: {new Date(pw.createdAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </div>

                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                    pw.status === 'Work Order'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                      : 'bg-amber-100 text-amber-800 border border-amber-300'
                  }`}>
                    Status: {pw.status}
                  </span>
                </div>

                <div>
                  <h4 className="font-bold text-sm text-slate-900">{pw.title}</h4>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">{pw.description}</p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Location</div>
                    <div className="font-semibold text-slate-800 truncate">{pw.location.landmark}</div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Estimated Cost</div>
                    <div className="font-bold text-slate-900 font-mono">₹{pw.estimatedCostLakhs.toFixed(2)} Lakhs</div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Beneficiaries</div>
                    <div className="font-bold text-slate-900 font-mono">{pw.affectedPopulation} Villagers</div>
                  </div>
                  <div className="bg-slate-50 p-2 rounded-lg border border-slate-200">
                    <div className="text-[10px] text-slate-400 uppercase font-bold">Priority Score</div>
                    <div className="font-black text-emerald-700 font-mono text-sm">{pw.priorityScore}</div>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
};
