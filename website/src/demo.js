'use strict';

const SAMPLE_LINKEDIN = {
  company: `Narmada Plant Services
Industrial maintenance for plants.
About section is short. No recent company posts are visible in the pasted text.`,
  leadership: `Director name is listed. No posts from leaders are included in the paste.`
};

const DEMO_FIRMS = [
  {
    key: 'narmada',
    name: 'Narmada Plant Services',
    website: 'https://demo.brand-diagnostic.local/narmada-plant-services',
    linkedin: 'https://www.linkedin.com/company/narmada-plant-services-sample',
    sector: 'Industrial maintenance services',
    businessType: 'services',
    summary: 'A sample services firm with named clients, a clear plant-shutdown offer, and a usable website.',
    rivals: [
      {
        name: 'Deccan Turnaround Crew',
        website: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew'
      },
      {
        name: 'Sahyadri Rotating Works',
        website: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works'
      },
      {
        name: 'Konkan Site Services',
        website: 'https://demo.brand-diagnostic.local/konkan-site-services'
      }
    ]
  },
  {
    key: 'thin',
    name: 'Sample Thin Presence Co',
    website: 'https://demo.brand-diagnostic.local/thin-presence',
    linkedin: 'https://www.linkedin.com/company/sample-thin-presence',
    sector: 'B2B services',
    businessType: 'services',
    summary: 'A sample firm with almost no public evidence, used to show first steps instead of a score when coverage is thin.',
    rivals: [
      {
        name: 'Deccan Turnaround Crew',
        website: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew'
      },
      {
        name: 'Sahyadri Rotating Works',
        website: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works'
      },
      {
        name: 'Konkan Site Services',
        website: 'https://demo.brand-diagnostic.local/konkan-site-services'
      }
    ]
  }
];

const DEMO_PAGES = {
  narmada: {
    reachable: true,
    pages: {
      home: {
        url: 'https://demo.brand-diagnostic.local/narmada-plant-services',
        title: 'Narmada Plant Services | Shutdown and maintenance for process plants',
        text: `Narmada Plant Services helps specialty chemical and food-process plants in Gujarat and Maharashtra plan annual shutdowns.
We provide mechanical maintenance, piping replacement and rotating-equipment overhaul for plant heads and maintenance managers.
Unlike general contractors, we keep a dedicated shutdown planner on site from scope freeze to start-up.
Named clients: Saurashtra Organics, Deccan Food Processors, and Narmada Specialty Chem.
ISO 9001:2015 certificate no. Q-44192, valid to March 2027.
Case study: at Saurashtra Organics we cut shutdown duration from 18 days to 12 days and returned the plant to nameplate rate on day 13.
What buyers ask: typical shutdown crew size, permit-to-work, mobilisation time of 10 days, and how we hand back the plant.
Request a shutdown discussion. Call +91 265 000 1100 or use the enquiry form.
© 2026 Narmada Plant Services. Mobile-friendly site.`
      },
      about: {
        url: 'https://demo.brand-diagnostic.local/narmada-plant-services/about',
        title: 'About Narmada Plant Services',
        text: `Founded in 2004 by the Mehta family. Second-generation director R. Mehta now leads operations.
Milestones: 2008 first multi-plant contract; 2016 ISO 9001; 2022 dedicated rotating-equipment bay in Vadodara.
Delivery proof: 46 planned shutdowns completed since 2018, with start-up records signed by the client maintenance head.`
      },
      contact: {
        url: 'https://demo.brand-diagnostic.local/narmada-plant-services/contact',
        title: 'Contact',
        text: 'Enquiry form for plant maintenance and shutdown work. Phone and email listed. Narmada Plant Services.'
      }
    },
    reputation: [
      {
        source: 'https://demo.brand-diagnostic.local/narmada-plant-services/clients',
        extract: 'One unnamed comment from several years ago: good service.'
      }
    ],
    nameLogo: {
      websiteName: 'Narmada Plant Services',
      logoPresent: true,
      notes: 'Website title, footer and about page use Narmada Plant Services.'
    }
  },
  thin: {
    reachable: false,
    pages: {
      home: {
        url: 'https://demo.brand-diagnostic.local/thin-presence',
        title: 'Welcome',
        text: ''
      }
    },
    reputation: [],
    nameLogo: {
      websiteName: 'Welcome',
      logoPresent: false,
      notes: 'Sample source marked unreachable so coverage stays below 30.'
    }
  },
  deccan: {
    reachable: true,
    pages: {
      home: {
        url: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew',
        title: 'Deccan Turnaround Crew | Plant shutdowns',
        text: `Deccan Turnaround Crew runs mechanical shutdowns for fertiliser and chemical plants.
We serve maintenance heads who need a named crew and a frozen scope.
Clients: Godavari Fertilisers and two named sugar mills.
ISO 45001 certificate shown.
Case study: Godavari Fertilisers start-up two days early, with a 9% overtime saving.
FAQ covers crew size, safety induction and payment stages.
Enquiry form and phone on every page. © 2026 Deccan Turnaround Crew.`
      },
      about: {
        url: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew/about',
        title: 'About Deccan Turnaround Crew',
        text: 'Founded 1999. Milestones in 2007, 2015 and 2021. Delivery proof: 30 shutdown completion notes.'
      }
    },
    reputation: [
      {
        source: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew',
        extract: '2026 named testimonial from the maintenance head at Godavari Fertilisers.'
      }
    ],
    linkedin: {
      company: 'Deccan Turnaround Crew. Plant shutdowns for fertiliser and chemical plants. Monthly posts.',
      leadership: 'Director posts weekly on shutdown safety.'
    },
    nameLogo: { websiteName: 'Deccan Turnaround Crew', logoPresent: true, notes: 'Name consistent.' }
  },
  sahyadri: {
    reachable: true,
    pages: {
      home: {
        url: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works',
        title: 'Sahyadri Rotating Works',
        text: `Sahyadri Rotating Works repairs pumps, gearboxes and fans for process plants.
Clear offer for plant engineers. Named client: a Pune auto-components plant.
Contact page with phone. Site updated 2025. Basic capability list.`
      },
      about: {
        url: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works/about',
        title: 'About',
        text: 'Founded 2011. Workshop moved to Pune in 2018.'
      }
    },
    reputation: [
      {
        source: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works',
        extract: 'One unnamed comment: good service.'
      }
    ],
    linkedin: {
      company: 'Sahyadri Rotating Works. Pump and gearbox repair.',
      leadership: ''
    },
    nameLogo: { websiteName: 'Sahyadri Rotating Works', logoPresent: true, notes: 'Name consistent.' }
  },
  konkan: {
    reachable: true,
    pages: {
      home: {
        url: 'https://demo.brand-diagnostic.local/konkan-site-services',
        title: 'Konkan Site Services — quality service trust',
        text: 'We provide quality service and trust. Contact us. Industrial work. © 2019.'
      }
    },
    reputation: [],
    linkedin: { company: '', leadership: '' },
    nameLogo: { websiteName: 'Konkan Site Services', logoPresent: false, notes: 'Name on title only.' }
  }
};

const RIVAL_KEY_BY_HOST = {
  'deccan-turnaround-crew': 'deccan',
  'sahyadri-rotating-works': 'sahyadri',
  'konkan-site-services': 'konkan',
  'narmada-plant-services': 'narmada',
  'thin-presence': 'thin'
};

function demoKeyFromUrl(url) {
  if (!url) return null;
  const lower = String(url).toLowerCase();
  if (!lower.includes('demo.brand-diagnostic.local')) return null;
  for (const [needle, key] of Object.entries(RIVAL_KEY_BY_HOST)) {
    if (lower.includes(needle)) return key;
  }
  return null;
}

function getDemoFirm(key) {
  return DEMO_FIRMS.find((firm) => firm.key === key) || null;
}

function suggestRivals(sector, businessType) {
  const narmada = getDemoFirm('narmada');
  if ((businessType || 'services') === 'trading') {
    return [
      { name: 'Sample trading rival A (later type)', website: 'https://demo.brand-diagnostic.local/deccan-turnaround-crew' },
      { name: 'Sample trading rival B (later type)', website: 'https://demo.brand-diagnostic.local/sahyadri-rotating-works' },
      { name: 'Sample trading rival C (later type)', website: 'https://demo.brand-diagnostic.local/konkan-site-services' }
    ];
  }
  return narmada.rivals;
}

module.exports = {
  SAMPLE_LINKEDIN,
  DEMO_FIRMS,
  DEMO_PAGES,
  demoKeyFromUrl,
  getDemoFirm,
  suggestRivals
};
