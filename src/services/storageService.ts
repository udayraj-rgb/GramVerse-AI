import { Complaint, Household, InfrastructureAsset, OfflineSurveyRecord, UserRole, Village, PanchayatNotice, AuthSession } from '../types';
import { MOCK_COMPLAINTS, MOCK_HOUSEHOLDS, MOCK_INFRASTRUCTURE, MOCK_VILLAGES } from '../data/mockData';
import { AiService } from './aiService';
import { estimateImpact, priority, villageMetrics } from './scoring.js';
import { portal, request, PortalError, Snapshot } from './apiService';

export const sharedPortal = import.meta.env.VITE_SHARED_PORTAL === '1';

const STORAGE_KEYS = {
  ROLE: 'gramverse_current_role',
  VILLAGE_ID: 'gramverse_selected_village',
  COMPLAINTS: 'gramverse_complaints_data',
  HOUSEHOLDS: 'gramverse_households_data',
  INFRASTRUCTURE: 'gramverse_infrastructure_data',
  OFFLINE_QUEUE: 'gramverse_offline_queue',
  ONLINE_STATUS: 'gramverse_online_status',
  BACKEND_SYNCED: 'gramverse_backend_synced',
  DATA_VERSION: 'gramverse_data_version',
  NOTICES: 'gramverse_panchayat_notices',
  AUTH_SESSION: 'gramverse_auth_session'
};

export const INITIAL_MOCK_NOTICES: PanchayatNotice[] = [
  {
    id: 'not_01',
    villageId: 'vil_kothri',
    title: 'Special Gram Sabha Meeting',
    content: 'Date: 28 Nov 2026, 11:00 AM at Panchayat Bhavan. Agenda: GPDP 2025 village development plan, solar light installations, and drinking water tariff review.',
    category: 'Gram Sabha',
    priority: 'High',
    date: '26 Nov 2026',
    authorName: 'Rajesh Sharma',
    authorRole: 'Panchayat Secretary'
  },
  {
    id: 'not_02',
    villageId: 'vil_kothri',
    title: 'JJM Tap Water Field Testing Camp',
    content: 'VWSC members and PHED technicians are testing drinking water samples from all 9 wards. Villagers can bring drinking water samples for free chlorine/fluoride check.',
    category: 'Water Supply',
    priority: 'Normal',
    date: '25 Nov 2026',
    authorName: 'Sunita Bai',
    authorRole: 'Sarpanch'
  },
  {
    id: 'not_03',
    villageId: 'vil_kothri',
    title: 'PM-KISAN e-KYC & Aadhaar Seeding Camp',
    content: 'Special camp at Panchayat Common Service Centre for farmers whose 18th installment is pending due to land record verification or Aadhaar seeding.',
    category: 'Agriculture',
    priority: 'Normal',
    date: '24 Nov 2026',
    authorName: 'Pooja Verma',
    authorRole: 'Gram Mitra'
  }
];

const CURRENT_DATA_VERSION = 'v6_smooth_speed_optimized';

class StorageService {
  private live?: Snapshot;
  private version = 0;
  private photos = new Map<string, string>();
  private syncing?: Promise<{syncedCount: number; errors: number; backendSynced: boolean}>;
  private token = sessionStorage.getItem('gramverse.preview') || '';
  restoring = !!this.token;
  stale = false;

  constructor() {
    this.ensureFreshVersionData();
    const reconnect = () => {
      this.notifyChange();
      if (this.live && this.isOnline()) void this.refresh();
    };
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', () => this.notifyChange());
    window.addEventListener('focus', reconnect);
    window.setInterval(() => {
      if (this.live && this.isOnline() && !document.hidden) void this.refresh();
    }, 15000);
  }

  isLive() { return !!this.live; }

  private async previewData(session: AuthSession, signal?: AbortSignal) {
    const { token } = await (await request('/demo', '', 'POST', {
      role: session.role, name: session.user.name, village: session.user.villageName || MOCK_VILLAGES[0].name
    }, signal)).json();
    const snapshot: Snapshot = await (await request('/snapshot', token, 'GET', undefined, signal)).json();
    return { token: token as string, snapshot };
  }

  // A chat connection must not replace local complaints, surveys or the selected village.
  async connectChat(village: Village, signal: AbortSignal) {
    const session = this.getAuthSession();
    if (!session || !navigator.onLine) return;
    const { token, snapshot } = await this.previewData(session, AbortSignal.any([signal, AbortSignal.timeout(6000)]));
    const match = snapshot.villages.find(v => v.name === village.name);
    if (match) return {token, villageId: match.id};
  }

  private async startPreview(session: AuthSession) {
    try {
      const {token, snapshot} = await this.previewData(session);
      sessionStorage.setItem('gramverse.preview', token);
      localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
      this.token = token;
      this.live = snapshot;
      this.stale = false;
      this.notifyChange();
      void this.refresh();
      return snapshot.session;
    } catch {
      if (sharedPortal) throw new Error('Shared database unavailable');
      // Static hosting retains the original browser-only preview.
      if (this.live) return this.live.session;
      this.setAuthSession(session);
      return session;
    }
  }

  async streamChat(body: unknown, signal: AbortSignal, progress: (delta: string) => void, token = this.token) {
    const res = await request('/chat', token, 'POST', body, signal);
    return this.readChat(res, progress);
  }

  async villageAnswer(village: string, message: string, turns: unknown[], signal: AbortSignal, progress: (delta: string) => void) {
    const res = await fetch('/api/village', {
      method: 'POST', signal, headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({village, message, turns, stream:true})
    });
    if (res.status === 204) return null;
    if (!res.ok) throw new PortalError(res.status, 'Village records unavailable');
    return this.readChat(res, progress);
  }

  async hostedChat(message: string, turns: unknown[], signal: AbortSignal, progress: (delta: string) => void) {
    const res = await fetch('/api/grambot', {
      method: 'POST', signal, headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({message, turns})
    });
    if (!res.ok) throw new PortalError(res.status, 'Hosted chat unavailable');
    return this.readChat(res, progress);
  }

  private async readChat(res: Response, progress: (delta: string) => void) {
    if (!res.body) throw new Error('No chat stream');
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let pending = '';
    try {
      while (true) {
        const { done, value } = await reader.read();
        pending += value ?? '';
        const lines = pending.split('\n');
        pending = done ? '' : lines.pop()!;
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.delta) progress(event.delta);
          if (event.answer) return event;
        }
        if (done) throw new Error('Incomplete reply');
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
  }

  async assistant(path: 'classify' | 'vision', body: unknown) {
    if (!this.live) throw new Error('Browser preview');
    return portal('/' + path, this.token, 'POST', body);
  }

  async restore() {
    if (!this.restoring || this.version) return;
    await this.refresh();
    this.restoring = false;
    this.notifyChange();
  }

  async refresh() {
    const token = this.token;
    if (!token) return;
    const version = ++this.version;
    try {
      const next: Snapshot = await portal('/snapshot', token);
      if (version !== this.version) return;
      this.live = next;
      this.stale = false;
      for (const [id, url] of this.photos) {
        if (!next.complaints.some(c => (c.id === id && c.hasPhoto) || ("voice-" + c.id === id && c.hasVoice))) {
          URL.revokeObjectURL(url);
          this.photos.delete(id);
        }
      }
      for (const c of next.complaints) {
        if (c.hasVoice) {
          c.voiceUrl = this.photos.get('voice-' + c.id);
          if (!c.voiceUrl) void this.loadMedia(c, version, 'voice');
        }
        if (!c.hasPhoto) continue;
        c.imageUrl = this.photos.get(c.id);
        if (!c.imageUrl) void this.loadMedia(c, version, 'photo');
      }
      this.notifyChange();
      if (this.isOnline() && this.getOfflineQueue().length) void this.syncOfflineQueue();
    } catch (error) {
      if (version !== this.version) return;
      if (error instanceof PortalError && error.status === 401) this.clearAuthSession();
      else {
        this.stale = true;
        this.notifyChange();
      }
    }
  }

  private async loadMedia(c: Complaint, version: number, kind: 'photo' | 'voice') {
    try {
      const blob = await (await request('/complaints/' + c.id + '/' + kind, this.token)).blob();
      if (this.version !== version) return;
      const url = URL.createObjectURL(blob);
      if (kind === 'voice') c.voiceUrl = url;
      else c.imageUrl = url;
      this.photos.set(kind === 'voice' ? 'voice-' + c.id : c.id, url);
      if (this.live) this.live.complaints = [...this.live.complaints];
      this.notifyChange();
    } catch { /* Retry missing evidence on the next refresh. */ }
  }

  private async save(path: string, method: string, data?: unknown, onSaved?: (result: any) => void) {
    try {
      const token = this.token;
      const result = await portal(path, token, method, data);
      onSaved?.(result);
      if (token !== this.token) return false;
      await this.refresh();
      return token === this.token;
    } catch (error) {
      if (error instanceof PortalError && error.status === 401) this.clearAuthSession();
      window.alert(error instanceof PortalError ? error.message : 'Could not confirm the save. Check the connection and refresh before retrying.');
      return false;
    }
  }
  /** Ensure browser localStorage doesn't hold stale or outdated village/complaint data */
  private ensureFreshVersionData() {
    try {
      const storedVer = localStorage.getItem(STORAGE_KEYS.DATA_VERSION);
      if (storedVer !== CURRENT_DATA_VERSION) {
        localStorage.removeItem(STORAGE_KEYS.COMPLAINTS);
        localStorage.removeItem(STORAGE_KEYS.HOUSEHOLDS);
        localStorage.removeItem(STORAGE_KEYS.INFRASTRUCTURE);
        localStorage.removeItem(STORAGE_KEYS.VILLAGE_ID);
        localStorage.setItem(STORAGE_KEYS.DATA_VERSION, CURRENT_DATA_VERSION);
      }
    } catch {
      // Ignore if localStorage unavailable
    }
  }

  private notifyChange() {
    window.dispatchEvent(new Event('gramverse-storage-change'));
  }

  // Auth Session Management
  getAuthSession(): AuthSession | null {
    if (this.token) return this.live?.session || null;
    if (sharedPortal) return null;
    const saved = localStorage.getItem(STORAGE_KEYS.AUTH_SESSION);
    if (!saved) return null;
    try {
      return JSON.parse(saved);
    } catch {
      return null;
    }
  }

  setAuthSession(session: AuthSession) {
    if (this.live) return;
    localStorage.setItem(STORAGE_KEYS.AUTH_SESSION, JSON.stringify(session));
    this.setCurrentRole(session.role);
    if (session.user.villageId) {
      this.setSelectedVillageId(session.user.villageId);
    }
    this.notifyChange();
  }

  clearAuthSession() {
    if (this.token) void portal('/logout', this.token, 'POST').catch(() => {});
    sessionStorage.removeItem('gramverse.preview');
    this.token = '';
    this.version++;
    this.photos.forEach(url => URL.revokeObjectURL(url));
    this.photos.clear();
    this.live = undefined;
    this.stale = false;
    localStorage.removeItem(STORAGE_KEYS.AUTH_SESSION);
    this.notifyChange();
  }

  async loginAdmin(email: string): Promise<AuthSession> {
    const session: AuthSession = {
      isAuthenticated: true,
      role: 'admin',
      user: {
        id: 'usr_admin_01',
        name: 'Dr. Rajeshwari Sharma, IAS',
        email: email || 'admin.district@gramverse.gov.in',
        designation: 'District Collector & Magistrate (Sehore, MP)',
        phone: '+91 98290 11223'
      }
    };
    return this.startPreview(session);
  }

  async loginPanchayat(panchId: string, villageId: string): Promise<AuthSession> {
    const village = this.getVillages().find(v => v.id === villageId) || this.getVillages()[0];
    const session: AuthSession = {
      isAuthenticated: true,
      role: 'panchayat',
      user: {
        id: `usr_panch_${panchId || '01'}`,
        name: 'Mahendra Patel',
        email: 'sarpanch.kothri@panchayat.gov.in',
        designation: `Sarpanch, Gram Panchayat ${village.name}`,
        villageId: village.id,
        villageName: village.name,
        panchId: panchId || 'PANCH-MP-001',
        phone: '+91 94250 44556'
      }
    };
    return this.startPreview(session);
  }

  async loginCitizen(villageName: string, citizenName: string, aadharNumber: string): Promise<AuthSession> {
    const village = this.getVillages().find(v => v.name.toLowerCase() === villageName.toLowerCase()) || 
                    this.getVillages().find(v => v.id === villageName) || 
                    this.getVillages()[0];
    const cleanAadhar = aadharNumber.replace(/\D/g, '');
    const lastFour = cleanAadhar.slice(-4) || '7890';
    const formattedAadhar = cleanAadhar.length === 12 
      ? `${cleanAadhar.slice(0, 4)}-${cleanAadhar.slice(4, 8)}-${cleanAadhar.slice(8, 12)}`
      : (aadharNumber || `9823-4512-${lastFour}`);

    const session: AuthSession = {
      isAuthenticated: true,
      role: 'citizen',
      user: {
        id: `citizen_${village.id}_${citizenName.trim().toLowerCase()}`,
        name: citizenName.trim() || 'Rameshwar Lal Gurjar',
        email: `${(citizenName.trim() || 'citizen').toLowerCase().replace(/\s+/g, '.')}@village.in`,
        designation: `Resident & Citizen (Ward 3, ${village.name})`,
        villageId: village.id,
        villageName: village.name,
        aadharNumber: formattedAadhar,
        phone: '+91 97850 77889'
      }
    };
    return this.startPreview(session);
  }

  async loginSurvey(employeeId: string, villageId?: string): Promise<AuthSession> {
    const village = MOCK_VILLAGES.find(v => v.id === villageId) || MOCK_VILLAGES[0];
    const session: AuthSession = {
      isAuthenticated: true,
      role: 'survey',
      user: {
        id: `usr_survey_${employeeId || '01'}`,
        name: 'Pooja Verma',
        email: 'pooja.surveyor@gramverse.ngo',
        designation: 'Gram Mitra Field Surveyor (Ashta Block)',
        villageId: village.id,
        villageName: village.name,
        employeeId: employeeId || 'SURV-MP-8821',
        phone: '+91 96100 33445'
      }
    };
    return this.startPreview(session);
  }

  // Role Management
  getCurrentRole(): UserRole {
    const saved = localStorage.getItem(STORAGE_KEYS.ROLE);
    return (saved as UserRole) || 'panchayat';
  }

  setCurrentRole(role: UserRole) {
    localStorage.setItem(STORAGE_KEYS.ROLE, role);
    this.notifyChange();
  }

  // Selected Village
  getSelectedVillageId(): string {
    return localStorage.getItem(STORAGE_KEYS.VILLAGE_ID) || 'vil_kothri';
  }

  setSelectedVillageId(id: string) {
    localStorage.setItem(STORAGE_KEYS.VILLAGE_ID, id);
    this.notifyChange();
  }

  surveyVillages() {
    const available = this.getVillages();
    return MOCK_VILLAGES.map(v => available.find(row => row.name === v.name) || v);
  }

  getVillages(): Village[] {
    if (this.live && (sharedPortal || !this.token.startsWith('demo.'))) return this.live.villages;
    const villages = this.live?.villages ?? MOCK_VILLAGES;
    const assets = this.getInfrastructure();
    const issues = this.getComplaints();
    // Disregard untouched demo households. Never add a sample to Census totals.
    const surveys = this.getHouseholds().filter(h => {
      if (this.live) return !this.live.seedHouseholdIds?.includes(h.id);
      const seed = MOCK_HOUSEHOLDS.find(row => row.id === h.id);
      return !seed || seed.drinkingWaterSource !== h.drinkingWaterSource ||
        seed.hasSanitationToilet !== h.hasSanitationToilet || seed.hasElectricity !== h.hasElectricity;
    });
    return villages.map(v => villageMetrics(v, surveys, assets, issues));
  }

  // Online / Offline Simulation for PWA
  isOnline(): boolean {
    if (this.live && !navigator.onLine) return false;
    const saved = localStorage.getItem(STORAGE_KEYS.ONLINE_STATUS);
    return saved !== null ? JSON.parse(saved) : true;
  }

  setOnline(online: boolean) {
    localStorage.setItem(STORAGE_KEYS.ONLINE_STATUS, JSON.stringify(online));
    if (online && this.live) void this.refresh();
    this.notifyChange();
  }

  // Complaints
  getComplaints(): Complaint[] {
    const saved = this.live ? null : localStorage.getItem(STORAGE_KEYS.COMPLAINTS);
    const rows: Complaint[] = this.live?.complaints ?? (saved ? JSON.parse(saved) : MOCK_COMPLAINTS);
    return rows.map(row => {
      const c = {...row};
      const place = MOCK_VILLAGES.find(v => v.name === c.villageName);
      if (place && this.token.startsWith('demo.') && !c.affectedPopulation) {
        Object.assign(c, estimateImpact(place, c.category, c.title + ' ' + c.description));
      }
      c.priorityScore = priority(c.severity, c.affectedPopulation, c.estimatedCostLakhs);
      if ((this.token.startsWith('demo.') && !row.affectedPopulation) ||
          (!this.live && (MOCK_COMPLAINTS.some(seed => seed.id === c.id) ||
          c.id.startsWith('prop_') || c.aiOutput.modelVersion?.startsWith('Browser')))) {
        const match = AiService.classifyComplaintNLP(c.title + ' ' + c.description);
        c.aiOutput = {...c.aiOutput, predictedCategory:match.predictedCategory, confidence:match.confidence,
          modelVersion:match.modelVersion, reasoning:match.reasoning, cvDetections:[], cvAnalysisSummary:'No image model result.'};
      }
      return c;
    });
  }

  async addComplaint(complaint: Complaint) {
    if (this.live) return this.save('/complaints', 'POST', complaint, result => { complaint.id = String(result.id); });
    const list = this.getComplaints();
    const updated = [complaint, ...list];
    localStorage.setItem(STORAGE_KEYS.COMPLAINTS, JSON.stringify(updated));
    this.notifyChange();

  }

  async updateComplaintStatus(id: string, status: Complaint['status'], remarks?: string) {
    if (this.live) return this.save('/complaints/' + id, 'PATCH', { status, remarks });
    const list = this.getComplaints();
    const updated = list.map(c => {
      if (c.id === id) {
        return {
          ...c,
          status,
          updatedAt: new Date().toISOString(),
          panchayatRemarks: remarks !== undefined ? remarks : c.panchayatRemarks
        };
      }
      return c;
    });
    localStorage.setItem(STORAGE_KEYS.COMPLAINTS, JSON.stringify(updated));
    this.notifyChange();

  }

  async deleteComplaint(id: string) {
    if (this.live) return this.save('/complaints/' + id, 'DELETE');
    const list = this.getComplaints();
    const updated = list.filter(c => c.id !== id);
    localStorage.setItem(STORAGE_KEYS.COMPLAINTS, JSON.stringify(updated));
    this.notifyChange();
  }

  async overrideComplaintCategory(id: string, newCategory: Complaint['category'], reason: string, userDesignation: string) {
    if (this.live) return this.save('/complaints/' + id, 'PATCH', {category: newCategory, reason});
    const list = this.getComplaints();
    const updated = list.map(c => {
      if (c.id === id) {
        return {
          ...c,
          category: newCategory,
          updatedAt: new Date().toISOString(),
          aiOutput: {
            ...c.aiOutput,
            isOverridden: true,
            overriddenCategory: newCategory,
            overrideReason: reason
          },
          panchayatRemarks: `Category reclassified to ${newCategory} by ${userDesignation}. Reason: ${reason}`
        };
      }
      return c;
    });
    localStorage.setItem(STORAGE_KEYS.COMPLAINTS, JSON.stringify(updated));
    this.notifyChange();
  }

  // Households
  getHouseholds(): Household[] {
    if (this.live) return this.live.households;
    const saved = localStorage.getItem(STORAGE_KEYS.HOUSEHOLDS);
    if (!saved) {
      localStorage.setItem(STORAGE_KEYS.HOUSEHOLDS, JSON.stringify(MOCK_HOUSEHOLDS));
      return MOCK_HOUSEHOLDS;
    }
    return JSON.parse(saved);
  }

  async addHousehold(household: Household) {
    if (this.live) return this.save('/surveys/' + household.id, 'PUT', household);
    const list = this.getHouseholds();
    const updated = [household, ...list];
    localStorage.setItem(STORAGE_KEYS.HOUSEHOLDS, JSON.stringify(updated));
    this.notifyChange();

  }

  async updateHousehold(updatedHousehold: Household) {
    if (this.live) return this.save('/households/' + updatedHousehold.id, 'PUT', updatedHousehold);
    const list = this.getHouseholds();
    const updated = list.map(h => (h.id === updatedHousehold.id ? updatedHousehold : h));
    localStorage.setItem(STORAGE_KEYS.HOUSEHOLDS, JSON.stringify(updated));
    this.notifyChange();
  }

  async deleteHousehold(id: string) {
    if (this.live) return this.save('/households/' + id, 'DELETE');
    const list = this.getHouseholds();
    const updated = list.filter(h => h.id !== id);
    localStorage.setItem(STORAGE_KEYS.HOUSEHOLDS, JSON.stringify(updated));
    this.notifyChange();
  }

  // Infrastructure
  getInfrastructure(): InfrastructureAsset[] {
    if (this.live) return this.live.infrastructure;
    const saved = localStorage.getItem(STORAGE_KEYS.INFRASTRUCTURE);
    if (!saved) {
      localStorage.setItem(STORAGE_KEYS.INFRASTRUCTURE, JSON.stringify(MOCK_INFRASTRUCTURE));
      return MOCK_INFRASTRUCTURE;
    }
    return JSON.parse(saved);
  }

  addInfrastructure(asset: InfrastructureAsset) {
    const list = this.getInfrastructure();
    const updated = [asset, ...list];
    localStorage.setItem(STORAGE_KEYS.INFRASTRUCTURE, JSON.stringify(updated));
    this.notifyChange();
  }

  // Offline Survey Queue
  getOfflineQueue(): OfflineSurveyRecord[] {
    const saved = localStorage.getItem(this.queueKey());
    if (!saved) return [];
    return JSON.parse(saved);
  }

  addToOfflineQueue(item: Omit<OfflineSurveyRecord, 'id' | 'capturedAt' | 'synced' | 'syncAttempts' | 'status'>) {
    const queue = this.getOfflineQueue();
    const record: OfflineSurveyRecord = {
      ...item,
      id: 'off_' + Date.now() + '_' + Math.random().toString(36).substr(2, 4),
      capturedAt: new Date().toISOString(),
      synced: false,
      syncAttempts: 0,
      status: 'pending'
    };
    queue.push(record);
    localStorage.setItem(this.queueKey(), JSON.stringify(queue));
    this.notifyChange();
    return record;
  }

  private queueKey() {
    return this.live ? STORAGE_KEYS.OFFLINE_QUEUE + (sharedPortal ? ':shared:' : ':preview:') + this.live.session.user.id : STORAGE_KEYS.OFFLINE_QUEUE;
  }

  syncOfflineQueue() {
    if (!this.syncing) {
      this.syncing = this.flushQueue().finally(() => { this.syncing = undefined; });
    }
    return this.syncing;
  }

  private async flushQueue() {
    const key = this.queueKey();
    const token = this.token;
    let syncedCount = 0;
    for (const item of this.getOfflineQueue()) {
      if (!this.isOnline() || token !== this.token) break;
      let ok = false;
      try {
        if (this.live) {
          const result = await portal('/surveys/' + item.id, token, 'PUT', item.payload);
          ok = result.ack === item.id;
        } else {
          if (item.type === 'household') await this.addHousehold(item.payload);
          else this.addInfrastructure(item.payload);
          ok = true;
        }
      } catch { /* Preserve failed and unconfirmed records for replay. */ }
      if (token !== this.token) break;
      const current = this.getOfflineQueue();
      const pending = current.find(row => row.id === item.id);
      if (!pending) continue;
      pending.syncAttempts++;
      pending.status = 'failed';
      if (ok) syncedCount++;
      localStorage.setItem(key, JSON.stringify(current.filter(row => !ok || row.id !== item.id)));
      this.notifyChange();
    }
    if (syncedCount && token && token === this.token) await this.refresh();
    return { syncedCount, errors: this.getOfflineQueue().length, backendSynced: !!token && syncedCount > 0 };
  }

  // Notice Board Operations
  getNotices(villageId?: string): PanchayatNotice[] {
    try {
      if (this.live) return this.live.notices.filter(n => !villageId || n.villageId === villageId);
      const saved = localStorage.getItem(STORAGE_KEYS.NOTICES);
      let list: PanchayatNotice[] = saved ? JSON.parse(saved) : INITIAL_MOCK_NOTICES;
      if (villageId) {
        list = list.filter(n => n.villageId === villageId || n.villageId === 'all');
      }
      return list;
    } catch {
      return INITIAL_MOCK_NOTICES;
    }
  }

  async addNotice(notice: Omit<PanchayatNotice, 'id' | 'date'>) {
    if (this.live) return this.save('/notices', 'POST', notice);
    const list = this.getNotices();
    const newNotice: PanchayatNotice = {
      ...notice,
      id: 'not_' + Date.now(),
      date: new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    };
    const updated = [newNotice, ...list];
    try {
      localStorage.setItem(STORAGE_KEYS.NOTICES, JSON.stringify(updated));
    } catch {}
    this.notifyChange();
    return newNotice;
  }

  async deleteNotice(id: string) {
    if (this.live) return this.save('/notices/' + id, 'DELETE');
    const list = this.getNotices();
    const updated = list.filter(n => n.id !== id);
    try {
      localStorage.setItem(STORAGE_KEYS.NOTICES, JSON.stringify(updated));
    } catch {}
    this.notifyChange();
  }

  resetAllToDefault() {
    localStorage.removeItem(STORAGE_KEYS.COMPLAINTS);
    localStorage.removeItem(STORAGE_KEYS.HOUSEHOLDS);
    localStorage.removeItem(STORAGE_KEYS.INFRASTRUCTURE);
    localStorage.removeItem(STORAGE_KEYS.OFFLINE_QUEUE);
    localStorage.removeItem(STORAGE_KEYS.NOTICES);
    this.notifyChange();
  }
}

export const storageService = new StorageService();
