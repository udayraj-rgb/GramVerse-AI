import React, { useState, useEffect } from 'react';
import { Village, Complaint, ComplaintCategory } from '../../types';
import { storageService } from '../../services/storageService';
import { AiService } from '../../services/aiService';
import {
  Calculator,
  Sliders,
  PlusCircle,
  CheckCircle2,
  Trash2,
  AlertTriangle,
  Landmark,
  MapPin,
  Sparkles,
  Layers,
  ArrowRight,
  X,
  FileCheck2,
  Check
} from 'lucide-react';

interface DevelopmentPlannerProps {
  village: Village;
}

const SCHEME_RECOMMENDATIONS: Record<ComplaintCategory, string> = {
  Water: 'Jal Jeevan Mission (JJM) / 15th Finance Commission Tied Grant',
  Road: 'PM Gram Sadak Yojana (PMGSY) / State Rural Connectivity Fund',
  Sanitation: 'Swachh Bharat Mission - Grameen (SBM-G) Phase II',
  Electricity: 'PM-Surya Ghar / Revamped Distribution Sector Scheme (RDSS)',
  Health: 'National Health Mission (NHM) / Ayushman Bharat Sub-Center',
  School: 'Samagra Shiksha Abhiyan / MP Local Area Development (MPLAD)'
};

const SUGGESTED_PROPOSALS: { title: string; category: ComplaintCategory; severity: number; pop: number; cost: number; landmark: string }[] = [
  {
    title: 'Install 15 Solar LED Streetlights in Ward 2 & Main Chauraha',
    category: 'Electricity',
    severity: 3,
    pop: 450,
    cost: 1.2,
    landmark: 'Ward 2 Chowk to Panchayat Bhavan'
  },
  {
    title: 'Drill Deep Community Borewell with Solar Submersible Pump',
    category: 'Water',
    severity: 5,
    pop: 850,
    cost: 2.5,
    landmark: 'Banjara Basti, Ward 4'
  },
  {
    title: 'Construct Cement Concrete (CC) Paved Road & Side Drain',
    category: 'Road',
    severity: 4,
    pop: 720,
    cost: 3.8,
    landmark: 'Primary School Link Road'
  },
  {
    title: 'Build Community Sanitary Complex (CSC) with Running Water',
    category: 'Sanitation',
    severity: 4,
    pop: 600,
    cost: 1.8,
    landmark: 'Near Weekly Haat Bazaar'
  }
];

export const DevelopmentPlanner: React.FC<DevelopmentPlannerProps> = ({ village }) => {
  // Strictly isolate complaints to the current village
  const [complaints, setComplaints] = useState<Complaint[]>(() =>
    storageService.getComplaints().filter(c => c.villageId === village.id && c.status !== 'Resolved')
  );

  // Interactive sandbox state
  const [sandboxSeverity, setSandboxSeverity] = useState<number>(4);
  const [sandboxPopulation, setSandboxPopulation] = useState<number>(650);
  const [sandboxCost, setSandboxCost] = useState<number>(1.5);

  // Proposal form state
  const [proposalTitle, setProposalTitle] = useState<string>('Install 15 Solar LED Streetlights in Ward 2 & Main Chauraha');
  const [proposalCategory, setProposalCategory] = useState<ComplaintCategory>('Electricity');
  const [proposalLandmark, setProposalLandmark] = useState<string>(`${village.name} - Ward 2 Chowk`);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [toastMessage, setToastMessage] = useState<{ text: string; type: 'success' | 'info' | 'delete' } | null>(null);

  useEffect(() => {
    const handleSync = () => {
      setComplaints(
        storageService.getComplaints().filter(c => c.villageId === village.id && c.status !== 'Resolved')
      );
    };
    handleSync();
    window.addEventListener('gramverse-storage-change', handleSync);
    return () => window.removeEventListener('gramverse-storage-change', handleSync);
  }, [village.id]);

  const sandboxResult = AiService.calculatePriorityScore(
    sandboxSeverity,
    sandboxPopulation,
    sandboxCost
  );

  const applySuggestedProposal = (item: typeof SUGGESTED_PROPOSALS[0]) => {
    setProposalTitle(item.title);
    setProposalCategory(item.category);
    setSandboxSeverity(item.severity);
    setSandboxPopulation(item.pop);
    setSandboxCost(item.cost);
    setProposalLandmark(`${village.name} - ${item.landmark}`);
  };

  const handleAddProposalToPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!proposalTitle.trim()) {
      alert('Please enter a project title or proposal name.');
      return;
    }

    setIsSubmitting(true);
    const newProposal: Complaint = {
      id: `prop_${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 5)}`,
      citizenId: `panch_${village.id}`,
      citizenName: `Gram Sabha Resolution (GPDP 2025-26)`,
      citizenPhone: 'Panchayat Approved',
      villageId: village.id,
      villageName: village.name,
      title: proposalTitle.trim(),
      description: `Gram Sabha approved intervention scored via GPDP Multi-Criteria Priority Engine. Beneficiaries: ${sandboxPopulation} villagers, Hazard/Need Severity: ${sandboxSeverity}/5, Capital Expenditure: ₹${sandboxCost.toFixed(2)} Lakhs. Recommended Scheme: ${SCHEME_RECOMMENDATIONS[proposalCategory]}.`,
      category: proposalCategory,
      status: 'In Review',
      priorityScore: sandboxResult.score,
      severity: sandboxSeverity,
      affectedPopulation: sandboxPopulation,
      estimatedCostLakhs: sandboxCost,
      location: {
        lat: village.center ? village.center[0] + (storageService.isLive() ? 0 : (Math.random() - 0.5) * 0.004) : 23.0 + Math.random() * 0.01,
        lng: village.center ? village.center[1] + (storageService.isLive() ? 0 : (Math.random() - 0.5) * 0.004) : 77.0 + Math.random() * 0.01,
        landmark: proposalLandmark.trim() || `${village.name} Ward Intervention`
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      aiOutput: {
        predictedCategory: proposalCategory,
        confidence: 0.98,
        reasoning: `Formula: (${sandboxSeverity} × ${sandboxPopulation}) ÷ ${sandboxCost}L = ${sandboxResult.score}. Tier: ${sandboxResult.tier}. Verified against GPDP 2025-26 guidelines.`,
        modelVersion: 'GPDP-Formula-v2',
        timestamp: new Date().toISOString(),
        cvDetections: []
      },
      panchayatRemarks: `Formally resolved during Gram Sabha meeting on ${new Date().toLocaleDateString('en-IN')}`
    };

    if (await storageService.addComplaint(newProposal) === false) { setIsSubmitting(false); return; }
    setIsSubmitting(false);

    setToastMessage({
      text: `🎉 Project "${newProposal.title}" (Score: ${newProposal.priorityScore}) added to ${village.name}'s Ranked Action Register!`,
      type: 'success'
    });

    // Reset title with a fresh blank or alternative
    setProposalTitle('');
  };

  const handleUpdateStatus = async (id: string, newStatus: Complaint['status'], title: string) => {
    if (await storageService.updateComplaintStatus(id, newStatus) === false) return;
    setToastMessage({
      text: newStatus === 'Resolved'
        ? `✅ "${title}" marked as Resolved and archived from active planning backlog.`
        : `📋 "${title}" officially sanctioned with Work Order!`,
      type: 'info'
    });
  };

  const handleDeleteItem = async (id: string, title: string) => {
    if (window.confirm(`Delete "${title}" from the ${village.name} Action Register?`)) {
      if (await storageService.deleteComplaint(id) === false) return;
      setToastMessage({
        text: `🗑️ Item "${title}" removed from the register.`,
        type: 'delete'
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Alert */}
      {toastMessage && (
        <div className={`p-4 rounded-xl flex items-center justify-between text-xs font-semibold shadow-md transition animate-in fade-in duration-200 ${
          toastMessage.type === 'success'
            ? 'bg-emerald-900 text-emerald-100 border border-emerald-700'
            : toastMessage.type === 'delete'
            ? 'bg-rose-900 text-rose-100 border border-rose-700'
            : 'bg-indigo-900 text-indigo-100 border border-indigo-700'
        }`}>
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-300" />
            <span>{toastMessage.text}</span>
          </div>
          <button onClick={() => setToastMessage(null)} className="text-white/70 hover:text-white p-1">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-xs font-semibold mb-2">
            <Calculator className="w-3.5 h-3.5" /> Explainable Rule-Based Logic
          </div>
          <h2 className="text-lg font-bold text-slate-900">
            Village Development Priority Planner ({village.name} GP)
          </h2>
          <p className="text-xs text-slate-500 max-w-xl">
            Simulate hypothetical projects during Gram Sabha meetings, compute transparent priority scores, and commit approved works directly into the GPDP Action Register.
          </p>
        </div>

        <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs text-slate-700">
          <div className="font-semibold text-slate-900 mb-0.5">Scoring Formula</div>
          <code className="text-[11px] font-mono text-emerald-700 bg-white px-2 py-0.5 rounded border border-slate-200 block">
            Score = (Severity [1-5] × Population) ÷ Cost (Lakhs)
          </code>
        </div>
      </div>

      {/* Interactive Simulation Sandbox & Proposal Creator */}
      <div className="bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 text-white rounded-2xl p-6 shadow-md border border-slate-700 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400">
              <Sliders className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base text-white">Interactive Priority Score Calculator & Proposal Sandbox</h3>
              <p className="text-xs text-slate-300">Tune parameters live and add approved interventions directly to your action register</p>
            </div>
          </div>
          <span className="text-[11px] text-emerald-300 bg-emerald-950/80 px-3 py-1 rounded-full border border-emerald-700/60 font-semibold self-start sm:self-auto">
            Live Scenario Simulation
          </span>
        </div>

        {/* Quick Suggestion Chips */}
        <div>
          <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-amber-400" />
            <span>Gram Sabha Quick Proposal Presets:</span>
          </div>
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_PROPOSALS.map((p, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => applySuggestedProposal(p)}
                className="text-xs px-2.5 py-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700 transition flex items-center gap-1.5 cursor-pointer"
              >
                <span className="font-semibold text-emerald-400">{p.category}:</span>
                <span className="truncate max-w-[200px] sm:max-w-xs">{p.title}</span>
              </button>
            ))}
          </div>
        </div>

        {/* 3 Parameter Sliders */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2 bg-slate-800/40 p-4 rounded-xl border border-slate-700/60">
          {/* Severity slider */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Hazard / Need Severity:</span>
              <span className="font-bold text-emerald-400 font-mono text-sm">{sandboxSeverity}/5</span>
            </div>
            <input
              type="range"
              min={1}
              max={5}
              step={1}
              value={sandboxSeverity}
              onChange={e => setSandboxSeverity(parseInt(e.target.value))}
              className="w-full accent-emerald-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>Minor (1)</span>
              <span>Moderate (3)</span>
              <span>Critical Emergency (5)</span>
            </div>
          </div>

          {/* Population input */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Beneficiaries Affected:</span>
              <span className="font-bold text-sky-400 font-mono text-sm">{sandboxPopulation} villagers</span>
            </div>
            <input
              type="range"
              min={50}
              max={3000}
              step={50}
              value={sandboxPopulation}
              onChange={e => setSandboxPopulation(parseInt(e.target.value))}
              className="w-full accent-sky-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>50 Residents</span>
              <span>1,500 Multi-Ward</span>
              <span>3,000 Entire GP</span>
            </div>
          </div>

          {/* Cost input */}
          <div className="space-y-2">
            <div className="flex justify-between text-xs">
              <span className="text-slate-300">Estimated Capital Cost:</span>
              <span className="font-bold text-amber-400 font-mono text-sm">₹{sandboxCost.toFixed(2)} Lakhs</span>
            </div>
            <input
              type="range"
              min={0.1}
              max={10.0}
              step={0.1}
              value={sandboxCost}
              onChange={e => setSandboxCost(parseFloat(e.target.value))}
              className="w-full accent-amber-500 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-400">
              <span>₹10,000</span>
              <span>₹5.0 Lakhs</span>
              <span>₹10.0 Lakhs</span>
            </div>
          </div>
        </div>

        {/* Live Calculation Output Card */}
        <div className="bg-white/10 backdrop-blur-md rounded-xl p-4 border border-white/15 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-slate-300 text-xs font-semibold">Mathematical Formula Breakdown:</span>
            </div>
            <div className="font-mono text-emerald-300 font-bold text-sm">{sandboxResult.formulaBreakdown}</div>
            <div className="text-[11px] text-slate-300">
              Recommended Funding Scheme: <strong className="text-amber-300">{SCHEME_RECOMMENDATIONS[proposalCategory]}</strong>
            </div>
          </div>

          <div className="flex items-center gap-4 bg-slate-900/60 px-4 py-2.5 rounded-xl border border-slate-700/80">
            <div className="text-right">
              <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Priority Tier</span>
              <span className={`font-bold px-2.5 py-0.5 rounded-full text-xs inline-block mt-0.5 ${
                sandboxResult.tier === 'Critical'
                  ? 'bg-rose-500 text-white'
                  : sandboxResult.tier === 'High'
                  ? 'bg-amber-500 text-slate-950 font-extrabold'
                  : 'bg-emerald-500 text-slate-950 font-extrabold'
              }`}>
                {sandboxResult.tier} Intervention
              </span>
            </div>
            <div className="text-3xl font-black font-mono text-white tracking-tight">
              {sandboxResult.score}
            </div>
          </div>
        </div>

        {/* Project Commit Form */}
        <form onSubmit={handleAddProposalToPlan} className="bg-slate-800/80 p-4 sm:p-5 rounded-xl border border-slate-700 space-y-4">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
            <Landmark className="w-4 h-4 text-emerald-400" />
            <span>Commit This Simulation as Official Gram Sabha Proposal</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 text-xs">
            {/* Title */}
            <div className="sm:col-span-6 space-y-1">
              <label className="text-slate-300 font-semibold block">Proposed Project / Work Name:</label>
              <input
                type="text"
                required
                value={proposalTitle}
                onChange={e => setProposalTitle(e.target.value)}
                placeholder="e.g., Deepening of Village Check-Dam & Canal Repair"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-emerald-400"
              />
            </div>

            {/* Category */}
            <div className="sm:col-span-3 space-y-1">
              <label className="text-slate-300 font-semibold block">Infrastructure Sector:</label>
              <select
                value={proposalCategory}
                onChange={e => setProposalCategory(e.target.value as ComplaintCategory)}
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white focus:outline-hidden focus:ring-2 focus:ring-emerald-400 cursor-pointer"
              >
                <option value="Water">Water (Drinking / Irrigation)</option>
                <option value="Road">Road & Connectivity</option>
                <option value="Sanitation">Sanitation & Drainage</option>
                <option value="Electricity">Electricity & Solar</option>
                <option value="School">School & Education</option>
                <option value="Health">Health & Anganwadi</option>
              </select>
            </div>

            {/* Landmark */}
            <div className="sm:col-span-3 space-y-1">
              <label className="text-slate-300 font-semibold block">Location / Ward Landmark:</label>
              <input
                type="text"
                value={proposalLandmark}
                onChange={e => setProposalLandmark(e.target.value)}
                placeholder="e.g., Near Ward 3 Anganwadi"
                className="w-full px-3 py-2 bg-slate-900 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-hidden focus:ring-2 focus:ring-emerald-400"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1 border-t border-slate-700/60">
            <div className="text-[11px] text-slate-300">
              Will be saved to <strong className="text-white">{village.name} GP</strong> with Priority Score{' '}
              <strong className="text-emerald-400 font-mono text-xs">{sandboxResult.score}</strong> ({sandboxResult.tier})
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !proposalTitle.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50 text-slate-950 font-extrabold text-xs shadow-md transition cursor-pointer"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Add Proposed Work to Action Plan</span>
            </button>
          </div>
        </form>
      </div>

      {/* Ranked Village Priority Interventions */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-slate-50/70">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-bold text-sm text-slate-900">Ranked Action Register ({village.name} GP)</h3>
              <span className="text-[11px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 border border-emerald-200">
                GPDP 2025-26
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Strictly isolated to {village.name}. Automatically sorted by priority score for Gram Sabha fund sanction.
            </p>
          </div>
          <span className="text-xs font-bold text-slate-700 bg-white border border-slate-200 px-3 py-1 rounded-xl shadow-2xs self-start sm:self-auto">
            {complaints.length} Total Interventions Queued
          </span>
        </div>

        <div className="divide-y divide-slate-100">
          {complaints.length === 0 ? (
            <div className="p-12 text-center text-slate-400">
              <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2 opacity-80" />
              <p className="font-bold text-slate-700">No pending interventions in {village.name}</p>
              <p className="text-xs text-slate-400 mt-1">Use the Interactive Calculator above to simulate and add new Gram Sabha proposals!</p>
            </div>
          ) : (
            complaints
              .sort((a, b) => b.priorityScore - a.priorityScore)
              .map((item, index) => {
                const isGramSabha = item.citizenName?.includes('Gram Sabha') || item.id.startsWith('prop_');
                return (
                  <div key={item.id} className="p-5 hover:bg-slate-50/80 transition flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      {/* Priority Rank Badge */}
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center font-black text-sm shrink-0 shadow-2xs ${
                        index === 0
                          ? 'bg-rose-600 text-white shadow-rose-500/20'
                          : index === 1
                          ? 'bg-amber-500 text-white shadow-amber-500/20'
                          : 'bg-slate-100 text-slate-700 border border-slate-200'
                      }`}>
                        #{index + 1}
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-800 border border-slate-200">
                            {item.category}
                          </span>

                          {isGramSabha ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                              <Landmark className="w-3 h-3 text-indigo-600" /> Gram Sabha Resolution
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-50 text-slate-600 border border-slate-200">
                              Citizen Grievance ({item.citizenName})
                            </span>
                          )}

                          <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            item.status === 'Work Order'
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                              : 'bg-amber-100 text-amber-800 border border-amber-300'
                          }`}>
                            Status: {item.status}
                          </span>

                          <span className="text-xs text-slate-400 flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-400" /> {item.location.landmark}
                          </span>
                        </div>

                        <h4 className="font-bold text-sm text-slate-900">{item.title}</h4>
                        <p className="text-xs text-slate-600 max-w-2xl leading-relaxed">{item.description}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between lg:justify-end gap-5 shrink-0 pt-3 lg:pt-0 border-t lg:border-t-0 border-slate-100">
                      {/* Metric summary */}
                      <div className="text-left lg:text-right space-y-0.5 text-xs">
                        <div className="text-slate-500">
                          Severity: <strong className="text-slate-900 font-mono">{item.severity}/5</strong>
                        </div>
                        <div className="text-slate-500">
                          Beneficiaries: <strong className="text-slate-900 font-mono">{item.affectedPopulation.toLocaleString('en-IN')}</strong>
                        </div>
                        <div className="text-slate-500">
                          Est. Cost: <strong className="text-slate-900 font-mono">₹{item.estimatedCostLakhs.toFixed(2)}L</strong>
                        </div>
                      </div>

                      {/* Score Badge */}
                      <div className="text-right">
                        <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Priority Score</div>
                        <div className="text-2xl font-black font-mono text-emerald-700">
                          {item.priorityScore}
                        </div>
                      </div>

                      {/* Action buttons */}
                      <div className="flex items-center gap-1.5 w-full lg:w-auto justify-end">
                        {item.status !== 'Work Order' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateStatus(item.id, 'Work Order', item.title)}
                            title="Issue Work Order for GPDP Sanction"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition cursor-pointer"
                          >
                            <FileCheck2 className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Sanction Work Order</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => handleUpdateStatus(item.id, 'Resolved', item.title)}
                          title="Mark this intervention as Completed/Resolved"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition cursor-pointer"
                        >
                          <Check className="w-3.5 h-3.5 text-sky-600" />
                          <span>Resolve</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDeleteItem(item.id, item.title)}
                          title="Remove intervention from register"
                          className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 border border-transparent hover:border-rose-200 rounded-lg transition cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })
          )}
        </div>
      </div>
    </div>
  );
};
