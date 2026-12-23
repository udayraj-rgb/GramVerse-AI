import React from 'react';
import { UserRole } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import {
  Building2,
  BarChart3,
  FileSpreadsheet,
  LayoutDashboard,
  AlertCircle,
  Users,
  Calculator,
  Home,
  FilePlus,
  Compass,
  Clock,
  Bot,
  Smartphone,
  CloudUpload,
  MapPin
} from 'lucide-react';

interface SidebarProps {
  currentRole: UserRole;
  activeTab: string;
  onTabChange: (tab: string) => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  currentRole,
  activeTab,
  onTabChange
}) => {
  const { t } = useLanguage();

  const getNavItems = () => {
    switch (currentRole) {
      case 'admin':
        return [
          { id: 'dashboard', label: t('nav.dashboard', 'Admin Overview'), icon: <Building2 className="w-4 h-4" /> },
          { id: 'analytics', label: t('nav.analytics', 'Village Comparison'), icon: <BarChart3 className="w-4 h-4" /> },
          { id: 'reports', label: t('nav.reports', 'Reports & Exports'), icon: <FileSpreadsheet className="w-4 h-4" /> },
          { id: 'chatbot', label: 'GramBot AI (RAG)', icon: <Bot className="w-4 h-4" /> },
        ];
      case 'panchayat':
        return [
          { id: 'dashboard', label: t('nav.dashboard', 'Dashboard & GIS Map'), icon: <LayoutDashboard className="w-4 h-4" /> },
          { id: 'complaints', label: t('nav.complaints', 'Grievance AI Review'), icon: <AlertCircle className="w-4 h-4" /> },
          { id: 'households', label: t('nav.registry', 'Household Registry'), icon: <Users className="w-4 h-4" /> },
          { id: 'planner', label: t('nav.planner', 'Development Planner'), icon: <Calculator className="w-4 h-4" /> },
          { id: 'chatbot', label: 'GramBot AI (RAG)', icon: <Bot className="w-4 h-4" /> },
        ];
      case 'citizen':
        return [
          { id: 'home', label: t('nav.home', 'Citizen Home'), icon: <Home className="w-4 h-4" /> },
          { id: 'submit', label: t('nav.lodge', 'Lodge Grievance'), icon: <FilePlus className="w-4 h-4" /> },
          { id: 'schemes', label: t('nav.schemes', 'Scheme Explorer'), icon: <Compass className="w-4 h-4" /> },
          { id: 'tracking', label: t('nav.track', 'Track Complaints'), icon: <Clock className="w-4 h-4" /> },
          { id: 'chatbot', label: 'GramBot AI (RAG)', icon: <Bot className="w-4 h-4" /> },
        ];
      case 'survey':
        return [
          { id: 'home', label: t('nav.survey_home', 'Survey PWA Forms'), icon: <Smartphone className="w-4 h-4" /> },
          { id: 'queue', label: 'Offline Sync Queue', icon: <CloudUpload className="w-4 h-4" /> },
        ];
    }
  };

  const items = getNavItems();

  return (
    <aside className="w-64 bg-white border-r border-slate-200/90 hidden md:flex flex-col justify-between p-4 shrink-0">
      <div className="space-y-6">
        <div>
          <div className="text-[10px] font-bold text-slate-400 uppercase tracking-wider px-3 mb-2">
            Navigation ({currentRole.toUpperCase()})
          </div>
          <nav className="space-y-1">
            {items.map(item => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-semibold transition ${
                    isActive
                      ? 'bg-slate-900 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                  }`}
                >
                  <span className={isActive ? 'text-emerald-400' : 'text-slate-500'}>
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      <div className="p-3 bg-slate-900 rounded-xl border border-slate-800 text-white flex flex-col items-center gap-2 shadow-sm">
        <img src="/logo.jpg" alt="GramVerse AI" className="w-full max-w-[170px] h-auto rounded-lg object-contain bg-[#17232b] p-1.5 border border-slate-700/80 shadow-xs" />
        <div className="text-center">
          <div className="text-[10px] text-emerald-400 font-semibold tracking-wide">Village Governance Cloud v1.0.0</div>
        </div>
      </div>
    </aside>
  );
};
