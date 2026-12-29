'use strict';

// Customer-facing wording. Tone: plain English, executive, second person, no jargon.

const ITEM_WHY = {
  proof: 'Before a buyer trusts a new supplier, they look for named clients, certifications and evidence of results.',
  proposition: 'Buyers shortlist the firms they can describe in one sentence. If they cannot say what makes you different, they compare you on price.',
  website: 'Your website is usually the first complete picture a buyer sees, often before they ever speak to you.',
  reputation: 'Buyers trust what other customers say far more than what a firm says about itself.',
  visibility: 'Most buyers begin by searching for the service they need, not for your name.',
  track_record: 'A visible history of milestones and delivery shows the business, not just one person, can be relied on.',
  linkedin: 'Buyers and their colleagues check LinkedIn to confirm the firm and its leaders are credible and active.',
  name_logo: 'A consistent name and logo reassure buyers that every touchpoint belongs to the same, established firm.'
};

const FIRST_STEPS = {
  website: 'Appoint one owner for the website and enquiries. Within 30 days, make your capabilities, an enquiry route and a current date clear on every page.',
  name_logo: 'Use one firm name and one logo everywhere: website, LinkedIn, Google, directories and printed material.',
  linkedin: 'Complete the company page and ask two senior leaders to keep their profiles current and post regularly.',
  proposition: 'Agree one sentence that states whom you serve, the problem you solve and the proof. Lead with it on your homepage and LinkedIn.',
  proof: 'Agree which clients you may name, and publish one short case study with a measurable result.',
  reputation: 'Ask three recent clients for a short testimonial with their name, role and company, and encourage reviews on Google or IndiaMART.',
  track_record: 'Show your founding year, key milestones and a delivery fact, such as projects completed, on the About page.',
  visibility: 'Once your message is clear, identify the searches buyers use for your service and build pages that answer them.'
};

const ACTION_LABELS = {
  website: 'Do it with guidance',
  name_logo: 'Do it yourself',
  linkedin: 'Do it yourself',
  proposition: 'Expert-led',
  proof: 'Do it with guidance',
  reputation: 'Do it yourself',
  track_record: 'Do it with guidance',
  visibility: 'Do it with guidance'
};

const PLAN_PLACE = {
  website: 'Days 1–30',
  name_logo: 'Days 1–30',
  linkedin: 'Days 1–30',
  proposition: 'Days 31–60',
  proof: 'Days 31–60',
  reputation: 'Days 31–60',
  track_record: 'Days 31–60',
  visibility: 'Days 61–90'
};

const OWNERS = {
  website: 'A named owner, supported by your web agency',
  name_logo: 'Marketing or office administration',
  linkedin: 'Founder and next-generation leader',
  proposition: 'Founder, with an independent adviser',
  proof: 'Sales head, with founder sign-off',
  reputation: 'Sales head',
  track_record: 'Next-generation leader',
  visibility: 'Marketing lead or agency'
};

const DONE_WHEN = {
  website: 'A buyer on a phone can see what you do, how to contact you and that the site is current within ten seconds, and the site answers at least seven of the twelve common buyer questions.',
  name_logo: 'The same name and logo appear on your website, LinkedIn, Google profile and directory listings.',
  linkedin: 'The company page is complete, posts at least twice a month, and two leaders share their expertise.',
  proposition: 'Your one-sentence proposition leads the homepage and LinkedIn, and three people in the firm describe you the same way.',
  proof: 'At least three named clients and one case study with a measurable result are on your website.',
  reputation: 'Three recent, named client testimonials are published, plus a Google or directory rating with five or more reviews.',
  track_record: 'Your About page shows the founding year, at least two dated milestones and one delivery fact.',
  visibility: 'You appear on the first page of Google for at least four of the ten buyer searches in this report.'
};

const RISK = {
  proof: 'Without visible proof, buyers see you as the riskier choice and push harder on price.',
  proposition: 'When buyers cannot see what sets you apart, price becomes the deciding factor.',
  website: 'An incomplete or dated website makes a capable firm look smaller than it is.',
  reputation: 'With no independent endorsement, buyers rely on your word alone, which slows trust.',
  visibility: 'Buyers who do not find you while building a shortlist rarely add you later.',
  track_record: 'Without visible history, buyers may question whether you can deliver larger or repeat contracts.',
  linkedin: 'A thin LinkedIn presence can raise doubts during a buyer\'s background check.',
  name_logo: 'Inconsistent naming creates doubt about whether buyers have found the right firm.'
};

// Research explains principles only. It is never a promise of returns.
const RESEARCH = {
  proof: 'Around 90% of B2B buyers purchase from the shortlist they start with (Bain & Company, 2026). Visible proof is what earns a place on it.',
  proposition: 'Around 90% of B2B buyers purchase from the shortlist they start with (Bain & Company, 2026). Firms with a clear, memorable message are more likely to be on it.',
  reputation: 'Around 90% of B2B buyers purchase from the shortlist they start with (Bain & Company, 2026). Peer recommendations strongly shape that list.',
  visibility: 'Only about 5% of B2B buyers are in the market at any one time (Ehrenberg-Bass Institute for the LinkedIn B2B Institute). Being easy to find when they start looking is essential.',
  website: 'Firms that responded to an online enquiry within an hour were nearly seven times more likely to reach a decision-maker (Harvard Business Review, 2011). A clear enquiry route starts that process.',
  track_record: 'Family businesses are trusted about 12 points more than business in general (Edelman, cited by PwC India, 2023). A visible track record turns that trust into evidence.',
  linkedin: 'Only about 5% of B2B buyers are in the market at any one time (Ehrenberg-Bass Institute for the LinkedIn B2B Institute). Regular, expert content keeps you in mind until they are.',
  name_logo: 'Consistent naming and visual identity help buyers recognise you each time they encounter the firm.'
};

function strengthSentence(row) {
  if (!row) return 'No single item stands out yet.';
  return `${row.name} is your strongest area, graded ${row.grade} out of 3.`;
}

function gapSentence(row, assessedCount) {
  if (!assessedCount) return 'Too little public information was available to identify a gap.';
  if (!row) return 'Every item we could assess is already at full marks.';
  return `${row.name} is your biggest opportunity, with ${row.stillToGain} points available.`;
}

function firstMoveSentence(row, assessedCount, gapRow) {
  if (!assessedCount) {
    return 'There is not yet enough public information about the firm. Start with a working website, a consistent firm name and a complete LinkedIn page.';
  }
  if (!row) return 'Every item we could assess is at full marks. Keep the evidence current.';
  const why = row.moveReason === 'rival_ahead'
    ? `Start here because ${row.rivalsAhead.join(' and ')} ${row.rivalsAhead.length > 1 ? 'are' : 'is'} clearly ahead on it, and it offers more points than the basics.`
    : 'Start here because strong foundations make every later investment work harder.';
  const gapNote = gapRow && gapRow.id !== row.id ? ` ${gapRow.name} follows next.` : '';
  return `Focus first on ${row.name}. ${FIRST_STEPS[row.id]} ${why}${gapNote}`;
}

module.exports = {
  ITEM_WHY,
  FIRST_STEPS,
  ACTION_LABELS,
  PLAN_PLACE,
  OWNERS,
  DONE_WHEN,
  RISK,
  RESEARCH,
  strengthSentence,
  gapSentence,
  firstMoveSentence
};
