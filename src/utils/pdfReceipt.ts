import { jsPDF } from 'jspdf';
import {
  formatDateTime,
  formatINRPlain,
  formatMonthYearLabel,
} from '../types/portal';

export interface ReceiptPdfPayload {
  marketName?: string;
  landlordName?: string;
  receiptNumber: string;
  shopNumber: string;
  tenantName: string;
  phoneLast4: string;
  monthYear: string;
  amountPaid: number;
  paymentMode: string;
  transactionRef?: string;
  notes?: string;
  approvedAtMillis: number;
}

export function downloadOfficialReceiptPdf(payload: ReceiptPdfPayload): void {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 16;
  const contentWidth = pageWidth - margin * 2;

  const marketName = (payload.marketName || 'Haroon Market').trim();
  const landlordName = (payload.landlordName || 'Rahim Ahmad').trim();
  const receiptNumber = (payload.receiptNumber || 'OFFICIAL-RECEIPT').trim();

  // Top Royal Blue Header Band
  doc.setFillColor(29, 78, 216); // #1D4ED8
  doc.rect(0, 0, pageWidth, 42, 'F');

  // Gold Accent Strip
  doc.setFillColor(217, 119, 6); // #D97706
  doc.rect(0, 42, pageWidth, 2.2, 'F');

  // Header Typography
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(marketName.toUpperCase(), margin, 18);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(219, 234, 254);
  doc.text('OFFICIAL RENT PAYMENT RECEIPT', margin, 26);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(253, 230, 138); // soft gold
  doc.text(`Landlord: ${landlordName}`, margin, 34);

  // Approved Seal Box on Right of Header
  doc.setFillColor(5, 150, 105); // #059669 Emerald
  doc.roundedRect(pageWidth - margin - 46, 12, 46, 18, 3, 3, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('DONE / APPROVED', pageWidth - margin - 23, 20, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Verified Payment', pageWidth - margin - 23, 26, { align: 'center' });

  // Receipt Metadata Bar
  let y = 55;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(226, 232, 240);
  doc.roundedRect(margin, y, contentWidth, 24, 3, 3, 'FD');

  doc.setTextColor(100, 116, 139);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.text('RECEIPT NUMBER', margin + 6, y + 8);
  doc.text('APPROVED DATE & TIME', margin + contentWidth / 2 + 4, y + 8);

  doc.setTextColor(15, 23, 42);
  doc.setFont('courier', 'bold');
  doc.setFontSize(12);
  doc.text(receiptNumber, margin + 6, y + 17);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(formatDateTime(payload.approvedAtMillis), margin + contentWidth / 2 + 4, y + 17);

  // Highlighted Amount Box
  y += 32;
  doc.setFillColor(236, 253, 245); // emerald-50
  doc.setDrawColor(167, 243, 208); // emerald-200
  doc.roundedRect(margin, y, contentWidth, 28, 3, 3, 'FD');

  doc.setTextColor(4, 120, 87);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('AMOUNT RECEIVED (INR)', margin + 6, y + 10);

  doc.setTextColor(6, 78, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(22);
  doc.text(formatINRPlain(payload.amountPaid), margin + 6, y + 21);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(5, 150, 105);
  doc.text(
    `Rent Period: ${formatMonthYearLabel(payload.monthYear)} (${payload.monthYear})`,
    pageWidth - margin - 6,
    y + 18,
    { align: 'right' }
  );

  // Structured Details Table
  y += 38;
  doc.setTextColor(30, 41, 59);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('Payment & Tenant Details', margin, y);

  y += 5;
  const rows: Array<[string, string]> = [
    ['Shop Number', payload.shopNumber || '—'],
    ['Tenant Name', payload.tenantName || '—'],
    ['Registered Mobile', payload.phoneLast4 ? `******${payload.phoneLast4}` : 'Verified Tenant'],
    ['Rent Month', `${formatMonthYearLabel(payload.monthYear)} (${payload.monthYear})`],
    ['Payment Mode', payload.paymentMode || '—'],
    ['UTR / Transaction Ref', payload.transactionRef?.trim() ? payload.transactionRef.trim() : 'N/A'],
    ['Landlord / Authorized By', landlordName],
  ];

  if (payload.notes?.trim()) {
    rows.push(['Tenant Note', payload.notes.trim()]);
  }

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);

  rows.forEach(([label, value], index) => {
    const rowY = y + index * 12;
    const isEven = index % 2 === 0;
    if (isEven) {
      doc.setFillColor(248, 250, 252);
      doc.rect(margin, rowY, contentWidth, 12, 'F');
    }
    doc.line(margin, rowY, margin + contentWidth, rowY);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(71, 85, 105);
    doc.text(label, margin + 5, rowY + 7.8);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(15, 23, 42);
    const wrapped = doc.splitTextToSize(value, contentWidth - 70);
    doc.text(wrapped[0] || '—', margin + 62, rowY + 7.8);
  });

  const tableBottom = y + rows.length * 12;
  doc.line(margin, tableBottom, margin + contentWidth, tableBottom);

  // Verification Signature & Footer
  const footerY = Math.max(tableBottom + 24, 248);
  doc.setDrawColor(203, 213, 225);
  doc.line(margin, footerY, margin + contentWidth, footerY);

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.setTextColor(29, 78, 216);
  doc.text(`${marketName} — Private Tenant Rent Portal`, margin, footerY + 8);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text(
    `This is an electronically verified receipt approved by Landlord ${landlordName}. No physical signature required.`,
    margin,
    footerY + 14
  );
  doc.text(
    `Downloaded on ${formatDateTime(Date.now())}`,
    margin,
    footerY + 20
  );

  const sanitizedReceipt = receiptNumber.replace(/[^a-zA-Z0-9_-]/g, '_');
  const sanitizedShop = (payload.shopNumber || 'Shop').replace(/[^a-zA-Z0-9_-]/g, '_');
  doc.save(`Haroon_Market_Receipt_${sanitizedShop}_${sanitizedReceipt}.pdf`);
}
