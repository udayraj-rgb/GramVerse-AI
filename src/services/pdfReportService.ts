import { jsPDF } from 'jspdf';
import { Village, Complaint } from '../types';

export interface ReportMetrics {
  totalPopulation: number;
  totalHouseholds: number;
  totalBudget: number;
  totalSpent: number;
  avgDevScore: number;
}

/**
 * Generates an official, beautifully designed District Governance & AI Analytics PDF report
 */
export function generateDistrictReportPDF(
  villages: Village[],
  complaints: Complaint[],
  metrics: ReportMetrics
): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // --- HEADER SECTION (Dark Slate Background) ---
  doc.setFillColor(15, 23, 42); // #0f172a (Slate 900)
  doc.rect(0, 0, pageWidth, 42, 'F');

  // Emerald Accent Stripe
  doc.setFillColor(16, 185, 129); // #10b981 (Emerald 500)
  doc.rect(0, 42, pageWidth, 2, 'F');

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text('GRAMVERSE-AI GOVERNANCE PLATFORM', margin, 16);

  // Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(52, 211, 153); // #34d399 (Emerald 400)
  doc.text('DISTRICT PLANNING REPORT - DEMO', margin, 24);

  // Metadata / Date
  doc.setFontSize(8.5);
  doc.setTextColor(203, 213, 225); // #cbd5e1
  const reportDate = new Date().toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
  doc.text(
    `District: ${villages[0].district} | Subdistrict: ${[...new Set(villages.map(v => v.block))].join(", ")} | Generated: ${reportDate} | Ref: GV-DIST-2026-MP`,
    margin,
    33
  );

  let currentY = 52;

  // --- EXECUTIVE SUMMARY SECTION ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. EXECUTIVE SUMMARY & DISTRICT BENCHMARKS', margin, currentY);
  currentY += 5;

  // 4 Metric Highlight Cards
  const cardWidth = (contentWidth - 9) / 4;
  const cardHeight = 22;

  const total2011Pop = villages.reduce((acc, v) => acc + (v.population2011 || 0), 0);
  const total2011HH = villages.reduce((acc, v) => acc + (v.totalHouseholds2011 || 0), 0);
  const summaryCards = [
    { label: 'POPULATION (2026 EST.)', value: metrics.totalPopulation.toLocaleString(), sub: total2011Pop ? `2011: ${total2011Pop.toLocaleString()} (${villages.length} GPs)` : `${villages.length} Panchayats` },
    { label: 'HOUSEHOLDS (2026 EST.)', value: metrics.totalHouseholds.toLocaleString(), sub: total2011HH ? `2011 Census: ${total2011HH.toLocaleString()}` : 'Census + Surveys' },
    { label: 'BUDGET UTILIZATION', value: `INR ${metrics.totalSpent.toFixed(1)}L / ${metrics.totalBudget.toFixed(1)}L`, sub: !metrics.totalBudget ? "Allocation unavailable" : `${((metrics.totalSpent / metrics.totalBudget) * 100).toFixed(0)}% Disbursed` },
    { label: 'DISTRICT DEV INDEX', value: `${metrics.avgDevScore} / 100`, sub: 'Mean of village scores' }
  ];

  summaryCards.forEach((card, idx) => {
    const x = margin + idx * (cardWidth + 3);
    // Background card
    doc.setFillColor(248, 250, 252); // Slate 50
    doc.roundedRect(x, currentY, cardWidth, cardHeight, 2, 2, 'F');
    doc.setDrawColor(226, 232, 240); // Slate 200
    doc.setLineWidth(0.3);
    doc.roundedRect(x, currentY, cardWidth, cardHeight, 2, 2, 'S');

    // Label
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(100, 116, 139); // Slate 500
    doc.text(card.label, x + 3, currentY + 6);

    // Value
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 42); // Slate 900
    doc.text(card.value, x + 3, currentY + 13);

    // Subtitle
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(5, 150, 105); // Emerald 600
    doc.text(card.sub, x + 3, currentY + 18.5);
  });

  currentY += cardHeight + 10;

  // --- VILLAGE COMPARISON MATRIX (TABLE) ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. VILLAGE GOVERNANCE & INFRASTRUCTURE MATRIX', margin, currentY);
  currentY += 6;

  // Table Headers
  const colWidths = [44, 25, 28, 28, 28, 29];
  const tableHeaders = ['Village / Panchayat', 'Population', 'Tap water', 'Road Quality', 'Dev Score', 'Complaints'];

  doc.setFillColor(30, 41, 59); // Slate 800
  doc.rect(margin, currentY, contentWidth, 7, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);

  let currentX = margin + 3;
  tableHeaders.forEach((h, i) => {
    doc.text(h, currentX, currentY + 5);
    currentX += colWidths[i];
  });
  currentY += 7;

  // Table Rows (Ranked descending by calculated Development Score)
  [...villages].sort((a, b) => b.developmentIndex - a.developmentIndex).forEach((vil, rIndex) => {
    const isEven = rIndex % 2 === 0;
    doc.setFillColor(isEven ? 255 : 241, isEven ? 255 : 245, isEven ? 255 : 249); // White vs Slate 50
    doc.rect(margin, currentY, contentWidth, 7, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, currentY + 7, margin + contentWidth, currentY + 7);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(30, 41, 59);

    let x = margin + 3;
    doc.setFont('helvetica', 'bold');
    doc.text(`#${rIndex + 1} ${vil.name} GP`, x, currentY + 5);
    x += colWidths[0];

    doc.setFont('helvetica', 'normal');
    doc.text(vil.population.toLocaleString(), x, currentY + 5);
    x += colWidths[1];

    doc.setTextColor(2, 132, 199); // Sky
    doc.text(`${vil.waterCoveragePct}%${vil.sampleSize ? ' n=' + vil.sampleSize : ''}`, x, currentY + 5);
    x += colWidths[2];

    doc.setTextColor(71, 85, 105);
    doc.text(`${vil.roadQualityIndex}/100 Grade`, x, currentY + 5);
    x += colWidths[3];

    doc.setFont('helvetica', 'bold');
    doc.setTextColor(5, 150, 105); // Emerald
    doc.text(`${vil.developmentIndex} / 100`, x, currentY + 5);
    x += colWidths[4];

    doc.setFont('helvetica', 'normal');
    doc.setTextColor(vil.activeComplaints > 0 ? 225 : 100, vil.activeComplaints > 0 ? 29 : 116, vil.activeComplaints > 0 ? 72 : 139);
    doc.text(`${vil.activeComplaints} Active`, x, currentY + 5);

    currentY += 7;
  });

  currentY += 9;

  // --- AI ENGINE TELEMETRY & GRIEVANCE TRIAGE ---
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('3. AI GRIEVANCE TRIAGING & GEOSPATIAL INTELLIGENCE', margin, currentY);
  currentY += 6;

  // Two column blocks for AI & Field stats
  const blockW = (contentWidth - 6) / 2;
  const blockH = 46;

  // Left Block: AI NLP & Computer Vision Telemetry
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, currentY, blockW, blockH, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, currentY, blockW, blockH, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Planning data and assumptions', margin + 4, currentY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);

  const activeWater = complaints.filter(c => c.category === 'Water').length;
  const activeRoad = complaints.filter(c => c.category === 'Road').length;
  const activeLight = complaints.filter(c => c.category === 'Electricity').length;
  const criticalCount = complaints.filter(c => c.status !== 'Resolved' && c.priorityScore >= 3000).length;

  const aiStats = [
    `Population & households: Census 2011 projected to 2026`,
    `Water/Elec/Sanit: 2026 Baseline + updated household surveys`,
    `Roads: Field inspection assets or open complaint proxy`,
    `High Priority Escalations (Score >= 3000): ${criticalCount} flagged for SLA`,
    `Dev Score: Mean of Water, Elec, Sanitation & Road Quality`
  ];

  aiStats.forEach((line, i) => {
    doc.text(`* ${line}`, margin + 4, currentY + 14 + i * 6);
  });

  // Right Block: Grievance Category Breakdown
  const rightX = margin + blockW + 6;
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(rightX, currentY, blockW, blockH, 2, 2, 'F');
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(rightX, currentY, blockW, blockH, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text('Complaint Categorization & Field Status', rightX + 4, currentY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(51, 65, 85);

  const fieldStats = [
    `Drinking Water (Jal Jeevan Mission): ${activeWater} total grievances`,
    `Road Infrastructure (Pradhan Mantri Gram Sadak): ${activeRoad} grievances`,
    `Solar Street Lighting & Grid Transformers: ${activeLight} grievances`,
    `Locations may be approximate`,
    `Offline Survey Queue: Automatic reconciliation upon network recovery`
  ];

  fieldStats.forEach((line, i) => {
    doc.text(`* ${line}`, rightX + 4, currentY + 14 + i * 6);
  });

  currentY += blockH + 10;

  // --- OFFICIAL SIGN-OFF & CERTIFICATION ---
  doc.setFillColor(240, 253, 244); // Emerald 50
  doc.roundedRect(margin, currentY, contentWidth, 24, 2, 2, 'F');
  doc.setDrawColor(167, 243, 208); // Emerald 200
  doc.roundedRect(margin, currentY, contentWidth, 24, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(6, 95, 70); // Emerald 800
  doc.text('SOURCES AND LIMITATIONS', margin + 4, currentY + 7);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(4, 120, 87);
  doc.text(
    'Sources: Census of India 2011 (ORGI PCA & HL-14) projected to 2026 using Sehore demographic growth (+22-33%), blended with field household surveys & road inspection/complaint estimates.',
    margin + 4,
    currentY + 13,
    { maxWidth: contentWidth - 8 }
  );

  // --- FOOTER SECTION ---
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text('GramVerse AI (v1.0.0) | Planning demonstration', margin, pageHeight - 8);
  doc.text('Page 1 of 1', pageWidth - margin - 15, pageHeight - 8);

  // Trigger browser download of PDF
  const filename = `GramVerse_District_Analytics_Report_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
}

/**
 * Generates an official Panchayat level Development & Grievance PDF report
 */
export function generatePanchayatReportPDF(village: Village, complaints: Complaint[]): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  const contentWidth = pageWidth - margin * 2;

  // Header Banner
  doc.setFillColor(6, 78, 59); // Emerald 900
  doc.rect(0, 0, pageWidth, 42, 'F');

  doc.setFillColor(16, 185, 129);
  doc.rect(0, 42, pageWidth, 2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.setTextColor(255, 255, 255);
  doc.text(`${village.name.toUpperCase()} GRAM PANCHAYAT REPORT`, margin, 16);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(167, 243, 208);
  doc.text('PANCHAYAT SECRETARY DEVELOPMENT & GRIEVANCE ACTION DOSSIER', margin, 24);

  doc.setFontSize(8.5);
  doc.setTextColor(209, 250, 229);
  doc.text(
    `Subdistrict: ${village.block} | District: ${village.district} | Population (2026 Est.): ${village.population.toLocaleString()} | Households: ${village.totalHouseholds.toLocaleString()} | Date: ${new Date().toLocaleDateString('en-IN')}`,
    margin,
    33
  );

  let currentY = 52;

  // Key Indicators
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('1. PANCHAYAT DEVELOPMENT SUMMARY', margin, currentY);
  currentY += 6;

  const cardWidth = (contentWidth - 6) / 3;
  const stats = [
    { title: 'DEVELOPMENT INDEX', val: `${village.developmentIndex} / 100`, sub: `Water ${village.waterCoveragePct}% | Elec ${village.electricityCoveragePct}% | Sanit ${village.sanitationCoveragePct}%` },
    { title: 'TAP WATER COVERAGE', val: `${village.waterCoveragePct}%`, sub: village.sampleSize ? `2026 Baseline + ${village.sampleSize} surveys` : '2026 JJM + Census Baseline' },
    { title: 'ROAD QUALITY INDEX', val: `${village.roadQualityIndex} / 100`, sub: village.roadCount ? `${village.roadCount} Road Inspection(s)` : 'Complaint-based estimate' }
  ];

  stats.forEach((s, idx) => {
    const x = margin + idx * (cardWidth + 3);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(x, currentY, cardWidth, 20, 2, 2, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, currentY, cardWidth, 20, 2, 2, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text(s.title, x + 3, currentY + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(15, 23, 42);
    doc.text(s.val, x + 3, currentY + 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(6.5);
    doc.setTextColor(5, 150, 105);
    doc.text(s.sub, x + 3, currentY + 17.5);
  });

  currentY += 28;

  // Grievance Table
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text('2. CITIZEN GRIEVANCE DOSSIER & WORK ORDERS', margin, currentY);
  currentY += 6;

  doc.setFillColor(30, 41, 59);
  doc.rect(margin, currentY, contentWidth, 7, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.setTextColor(255, 255, 255);
  doc.text('Complaint ID & Title', margin + 3, currentY + 5);
  doc.text('Category', margin + 85, currentY + 5);
  doc.text('Priority Score', margin + 115, currentY + 5);
  doc.text('Status & Work Order', margin + 145, currentY + 5);
  currentY += 7;

  const villageComplaints = complaints.filter(c => c.villageId === village.id);

  villageComplaints.sort((a,b) => b.priorityScore - a.priorityScore).slice(0, 12).forEach((cmp, i) => {
    const isEven = i % 2 === 0;
    doc.setFillColor(isEven ? 255 : 241, isEven ? 255 : 245, isEven ? 255 : 249);
    doc.rect(margin, currentY, contentWidth, 7, 'F');
    doc.setDrawColor(226, 232, 240);
    doc.line(margin, currentY + 7, margin + contentWidth, currentY + 7);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(15, 23, 42);
    doc.text(`${cmp.title.substring(0, 42)}`, margin + 3, currentY + 5);

    doc.setFont('helvetica', 'normal');
    doc.text(cmp.category, margin + 85, currentY + 5);

    doc.setTextColor(cmp.priorityScore >= 3000 ? 220 : 15, cmp.priorityScore >= 3000 ? 38 : 23, cmp.priorityScore >= 3000 ? 38 : 42);
    doc.text(`${cmp.priorityScore} Pts`, margin + 115, currentY + 5);

    doc.setTextColor(cmp.status === 'Resolved' ? 5 : 180, cmp.status === 'Resolved' ? 150 : 83, cmp.status === 'Resolved' ? 105 : 9);
    doc.text(cmp.status, margin + 145, currentY + 5);

    currentY += 7;
  });

  currentY += 10;

  // Certification Banner
  doc.setFillColor(240, 253, 244);
  doc.roundedRect(margin, currentY, contentWidth, 20, 2, 2, 'F');
  doc.setDrawColor(167, 243, 208);
  doc.roundedRect(margin, currentY, contentWidth, 20, 2, 2, 'S');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(6, 95, 70);
  doc.text('SOURCES AND LIMITATIONS', margin + 4, currentY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(4, 120, 87);
  doc.text(
    `Census 2011 baseline for ${village.name} (${village.population2011?.toLocaleString() || village.population.toLocaleString()} pop) projected to 2026 (${village.population.toLocaleString()} pop) and blended with updated household surveys, road inspections, and priority scoring.`,
    margin + 4,
    currentY + 12,
    { maxWidth: contentWidth - 8 }
  );

  // Footer
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.5);
  doc.setTextColor(148, 163, 184);
  doc.text(`GramVerse AI | ${village.name} Planning demo`, margin, pageHeight - 8);
  doc.text('Page 1 of 1', pageWidth - margin - 15, pageHeight - 8);

  const filename = `${village.name}_Gram_Panchayat_Report_${new Date().toISOString().split('T')[0]}.pdf`;
  doc.save(filename);
}
