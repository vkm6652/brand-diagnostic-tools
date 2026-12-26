'use strict';

const MODEL_VERSION = 'public-v1-2026-12-25';

const ITEMS = [
  {
    id: 'proof',
    name: 'Proof',
    weight: 7,
    collected: 'Client names, case studies, certifications',
    grades: {
      0: 'None',
      1: 'Logos or claims only',
      2: 'Named clients or valid certificates',
      3: 'Case studies with results'
    }
  },
  {
    id: 'proposition',
    name: 'Distinct proposition',
    weight: 6,
    collected: 'Homepage, About page, LinkedIn description',
    grades: {
      0: 'Unclear what it does',
      1: 'Generic: “quality, service, trust”',
      2: 'Clear customer and offer',
      3: 'Clear customer and offer, with a distinctive claim a buyer can repeat'
    }
  },
  {
    id: 'website',
    name: 'Website',
    weight: 6,
    collected: 'Capabilities, enquiry route, mobile view, last update',
    grades: {
      0: 'None or broken',
      1: 'Basic or outdated',
      2: 'Complete and current',
      3: 'Also answers buyers’ main questions'
    }
  },
  {
    id: 'reputation',
    name: 'Public reputation',
    weight: 5,
    collected: 'Reviews, testimonials, trade mentions',
    grades: {
      0: 'None',
      1: 'Few, old or unnamed',
      2: 'Recent and mostly positive',
      3: 'Recent, named, across several sources'
    }
  },
  {
    id: 'visibility',
    name: 'Visibility',
    weight: 5,
    collected: 'Buyer searches that describe the service, not the firm name',
    grades: {
      0: 'In none of the buyer searches',
      1: 'In 1–3 buyer searches',
      2: 'In 4–6 buyer searches',
      3: 'In 7 or more buyer searches'
    }
  },
  {
    id: 'track_record',
    name: 'Track record',
    weight: 5,
    collected: 'Years, projects, delivery evidence, family story',
    grades: {
      0: 'None',
      1: 'Founding year only',
      2: 'Story plus milestones',
      3: 'Milestones with delivery proof'
    }
  },
  {
    id: 'linkedin',
    name: 'LinkedIn',
    weight: 4,
    collected: 'Company page and leadership text pasted by the founder',
    grades: {
      0: 'None',
      1: 'Incomplete',
      2: 'Complete, active each month',
      3: 'Active, with leaders sharing expertise'
    }
  },
  {
    id: 'name_logo',
    name: 'Name and logo',
    weight: 2,
    collected: 'Website, pasted LinkedIn text, directories',
    grades: {
      0: 'Conflicting',
      1: 'Several differences',
      2: 'Minor differences',
      3: 'Fully consistent'
    }
  }
];

const ITEM_BY_ID = Object.fromEntries(ITEMS.map((item) => [item.id, item]));

const PUBLIC_POINTS = ITEMS.reduce((sum, item) => sum + item.weight, 0);

const MIN_POINTS_ASSESSED = 30;

// Foundations first, then clarity, then visibility. Growth comes last.
const INVESTMENT_ORDER = [
  'website',
  'name_logo',
  'linkedin',
  'proposition',
  'proof',
  'reputation',
  'track_record',
  'visibility'
];

const CHECK_STATEMENT = [
  'Proof: named clients, case studies and certifications',
  'Distinct proposition: whether a buyer can tell whom you serve and what you offer',
  'Website: capabilities, enquiry route, mobile view and whether the site looks current',
  'Public reputation: testimonials, reviews and trade mentions',
  'Visibility: whether buyer searches for the service find you (not searches for your firm name)',
  'Track record: years, projects, delivery evidence and the family story',
  'LinkedIn: company page and leadership, from text you paste (we do not scrape LinkedIn)',
  'Name and logo: whether the firm looks the same wherever a buyer checks'
];

module.exports = {
  MODEL_VERSION,
  ITEMS,
  ITEM_BY_ID,
  PUBLIC_POINTS,
  MIN_POINTS_ASSESSED,
  INVESTMENT_ORDER,
  CHECK_STATEMENT
};
