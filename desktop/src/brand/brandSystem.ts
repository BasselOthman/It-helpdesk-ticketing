/**
 * OFFICIAL CORPORATE SOFTWARE BRANDING SYSTEM
 * Unified Design Tokens & Identity Assets
 */

export const BRAND = {
  company: {
    name: 'Enterprise IT',
    legalName: 'Enterprise IT Company',
    website: 'https://example.com',
    suite: 'Enterprise Service Desk Suite',
    portalSubtitle: 'Internal Service Desk & Technical Operations',
  },
  products: {
    itDesk: {
      name: 'Followup',
      fullName: 'Followup',
      description: 'Internal IT Management, Ticket Tracking & Device Fleet Operations',
      version: '2.5.0',
    },
    reporter: {
      name: 'IT Help Desk',
      fullName: 'IT Help Desk',
      description: 'Departmental Technical Problem Reporting & Service Portal',
      version: '1.2.0',
    },
  },
  colors: {
    // Egyptian Royal Gold
    gold: {
      primary: '#C5A059',
      hover: '#B88D4B',
      dark: '#936E3A',
      light: '#FAF5EB',
      border: '#DFC58E',
      glow: 'rgba(197, 160, 89, 0.25)',
    },
    // Corporate Obsidian & Midnight Navy
    obsidian: {
      deep: '#080C14',
      bg: '#0B111F',
      card: '#111726',
      surface: '#162032',
      border: '#24334C',
      borderHover: '#374C6F',
    },
    // Light Workplace Neutrals
    light: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      alabaster: '#FAF8F5',
      border: '#E2E8F0',
      text: '#0F172A',
      secondaryText: '#64748B',
      mutedText: '#94A3B8',
    },
    // Enterprise Status Accents
    status: {
      new: { bg: '#FEF3C7', text: '#92400E', border: '#FDE68A', label: 'New' },
      inProgress: { bg: '#E0F2FE', text: '#0369A1', border: '#BAE6FD', label: 'In Progress' },
      onHold: { bg: '#F3E8FF', text: '#6B21A8', border: '#E9D5FF', label: 'On Hold' },
      completed: { bg: '#ECFDF5', text: '#047857', border: '#A7F3D0', label: 'Completed' },
      urgent: { bg: '#FEF2F2', text: '#B91C1C', border: '#FECACA', label: 'Urgent' },
    },
  },
  assets: {
    logoCropped: '/logo-cropped.png',
    logoTransparent: '/logo-transparent.png',
    logoJpg: '/logo.jpeg',
  },
};
