'use strict';

const MODEL_VERSION = 'public-v2-2026-12-29';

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

// Rivals are ranked only on items checked for every firm. Below this, no rank is given.
const MIN_COMMON_POINTS_FOR_RANK = 20;

const TIER_BY_ITEM = {
  website: 'foundations',
  name_logo: 'foundations',
  linkedin: 'foundations',
  proposition: 'clarity',
  proof: 'clarity',
  reputation: 'clarity',
  track_record: 'clarity',
  visibility: 'growth'
};

// Questions B2B buyers commonly need answered before they shortlist a supplier.
// A website "answers buyers' main questions" (website grade 3) when it covers at least BUYER_QUESTIONS_FOR_GRADE_3.
const BUYER_QUESTIONS = [
  { id: 'offer', question: 'What exactly do you offer?', pattern: /\b(our (services|products|capabilities|range|solutions)|we (offer|provide|supply|manufacture|make|design|install|repair|maintain|distribute|deal in|run|build|plan)|(makes|manufactures|supplies|provides|offers|distributes|repairs|installs|runs|builds|designs|fabricates|services|overhauls|deals in))\b/i },
  { id: 'customers', question: 'Which industries or customers do you serve?', pattern: /\b(industries (we serve|served)|sectors (we serve|served)|we serve|for (the )?[a-z-]+ (industry|industries|plants|manufacturers|companies|sector))\b/i },
  { id: 'clients', question: 'Who have you done this for?', pattern: /\b(our clients|clients include|customers include|case stud(y|ies)|success stor(y|ies)|projects? (completed|executed|delivered) for|worked with)\b/i },
  { id: 'certifications', question: 'Which certifications or standards do you meet?', pattern: /\b(iso\s?\d{4,5}|iatf\s?16949|ce mark|bis|nabl|nabh|asme|api\s?\d+[a-z]?|gmp|fssai|ped|zed|ul listed|bee star|certif(ied|icate|ication))/i },
  { id: 'capacity', question: 'How big is your capacity or team?', pattern: /\b(\d[\d,]*\+?\s*(tonnes|tons|units|pieces|engineers|technicians|employees|staff|people|sq\.? ?ft|square feet|machines)|capacity of|production capacity|team of \d+)/i },
  { id: 'lead_time', question: 'How fast can you deliver or respond?', pattern: /\b(lead time|delivery (time|within|in)|dispatch (within|in)|turnaround|mobili[sz]ation|within \d+ (hours|days|weeks)|same[- ]day|24\s?(x|\/)\s?7|response time)\b/i },
  { id: 'locations', question: 'Where do you operate?', pattern: /\b(pan[- ]india|branches?|offices? in|warehouses? in|service (area|network)|we (cover|serve) [A-Z]?[a-z]+|across india|locations)\b/i },
  { id: 'commercial', question: 'What are the commercial terms?', pattern: /\b(price list|pricing|minimum order|moq|payment terms|payment stages|credit terms|quotation|request a quote|get a quote)\b/i },
  { id: 'process', question: 'How do you work with a customer?', pattern: /\b(how we work|our process|our approach|methodology|step \d|steps|from enquiry to|scope freeze|handover|hand back)\b/i },
  { id: 'support', question: 'What happens after delivery?', pattern: /\b(warranty|guarantee|after[- ]sales|amc|annual maintenance|spares|service support|support team)\b/i },
  { id: 'documents', question: 'Can I download specifications or a profile?', pattern: /\b(brochure|catalogue|catalog|datasheet|data sheet|specifications?|company profile|download)\b/i },
  { id: 'contact', question: 'Whom do I contact, and how?', pattern: /(\+91[\s-]?\d|\b(call us|phone|email|e-mail|whatsapp|enquiry form|inquiry form|contact (us|form)|request a call)\b)/i }
];

const BUYER_QUESTIONS_FOR_GRADE_3 = 7;

// Claims that most firms make. When a firm and its rivals all use them, they do not set the firm apart.
const GENERIC_CLAIMS = [
  { id: 'quality', label: 'quality', pattern: /\b(high[- ]quality|quality (products|services|work)|best quality|superior quality|uncompromising quality|quality)\b/i },
  { id: 'service', label: 'service / customer satisfaction', pattern: /\b(customer satisfaction|customer[- ]centric|excellent service|best service)\b/i },
  { id: 'trust', label: 'trust / reliability', pattern: /\b(trust(ed|worthy)?|reliab(le|ility)|dependable)\b/i },
  { id: 'leading', label: 'leading / best / top', pattern: /\b(leading|market leader|best in (class|industry)|one of the (best|top|leading)|top[- ]notch|no\.? ?1)\b/i },
  { id: 'experience', label: 'years of experience', pattern: /\b(\d+\+?\s*years? of (experience|expertise)|decades of experience|vast experience|rich experience)\b/i },
  { id: 'timely', label: 'timely delivery', pattern: /\b(timely delivery|on[- ]time delivery|delivered on time)\b/i },
  { id: 'price', label: 'competitive price', pattern: /\b(competitive (price|pricing|rates)|affordable|cost[- ]effective|reasonable (price|rates))\b/i },
  { id: 'innovation', label: 'innovative / state of the art', pattern: /\b(innovative|innovation|state[- ]of[- ]the[- ]art|cutting[- ]edge|world[- ]class)\b/i },
  { id: 'one_stop', label: 'one-stop solution', pattern: /\b(one[- ]stop|end[- ]to[- ]end|total solutions?|complete solutions?)\b/i },
  { id: 'team', label: 'skilled / experienced team', pattern: /\b(skilled|experienced|dedicated|professional|expert) (team|staff|professionals|workforce|engineers)\b/i }
];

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
  'Proof: named clients, case studies with results, and certifications',
  'Distinct proposition: whether a buyer can tell whom you serve, what you offer and why you',
  'Website: capabilities, enquiry route, mobile layout, whether it looks current, and how many common buyer questions it answers',
  'Public reputation: named testimonials, Google and directory ratings (IndiaMART, Justdial, TradeIndia) and trade or news mentions',
  'Visibility: whether ten buyer searches for the service find you on page 1 of Google (not searches for your firm name)',
  'Track record: founding year, dated milestones, delivery evidence and the family story',
  'LinkedIn: company page and leadership, from text you paste (we do not scrape LinkedIn)',
  'Name and logo: whether the firm looks the same on the website, LinkedIn, Google and directories'
];

module.exports = {
  MODEL_VERSION,
  ITEMS,
  ITEM_BY_ID,
  PUBLIC_POINTS,
  MIN_POINTS_ASSESSED,
  MIN_COMMON_POINTS_FOR_RANK,
  INVESTMENT_ORDER,
  TIER_BY_ITEM,
  BUYER_QUESTIONS,
  BUYER_QUESTIONS_FOR_GRADE_3,
  GENERIC_CLAIMS,
  CHECK_STATEMENT
};
