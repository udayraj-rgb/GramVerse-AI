import type { ComplaintCategory } from '../types';
import { replyLanguage } from './replyLanguage.js';
import { AiService } from './aiService';

export interface ComplaintDraft {
  description: string;
  title?: string;
  landmark?: string;
  category?: ComplaintCategory;
}

type Step = 'choice' | 'issue' | 'location' | 'category' | 'review';
export interface Guide {
  step: Step;
  language: 'hi' | 'hinglish' | 'en';
  draft: ComplaintDraft;
  options: string[];
}
interface Reply { text: string; guide?: Guide; open?: ComplaintDraft }

const categories: ComplaintCategory[] = ['Road', 'Water', 'Sanitation', 'Electricity', 'School', 'Health'];

function describe(description: string): ComplaintDraft {
  const issue = description.split(/\s+(?:near|outside|beside|opposite|behind|next to)\s+/i)[0];
  const landmark = description.match(/\b(?:near|outside|beside|opposite|behind|next to)\s+[^.!?\n]+/i)?.[0];
  const prediction = AiService.classifyComplaintNLP(issue);
  const category = /street\s*light|bijli/i.test(issue) ? 'Electricity'
    : /\bpa?ani\b/i.test(issue) ? 'Water'
    : /\bsadak\b/i.test(issue) ? 'Road'
    : /\bkachra\b/i.test(issue) ? 'Sanitation'
    : prediction.categoryScores[prediction.predictedCategory] > 0.1 ? prediction.predictedCategory : undefined;
  const title = (issue.trim() || description).split(/[.!?।\n]/)[0].trim().slice(0, 90) || description.slice(0, 90);
  return {description, title, landmark, category};
}

export function complaintGuide(input: string, state?: Guide): Reply | undefined {
  const q = input.trim().toLowerCase().replace(/[.!?।]+$/, '').trim();
  const language = state?.options.includes(input) ? state.language : replyLanguage(input) || state?.language || 'en';
  const hindi = language === 'hi';
  const labels = hindi ? ['सड़क', 'पानी', 'सफाई', 'बिजली', 'स्कूल', 'स्वास्थ्य'] : categories;
  const say = (en: string, hi: string, roman: string) => hindi ? hi : language === 'hinglish' ? roman : en;
  const cancel = say('Cancel', 'रद्द करें', 'Cancel karein');
  const fill = say('Fill it for me', 'फ़ॉर्म भरें', 'Form bhar do');
  const help = say('Show steps', 'तरीका बताएं', 'Steps batao');
  const review = say('Review form', 'फ़ॉर्म देखें', 'Form dekhein');
  const change = say('Change category', 'श्रेणी बदलें', 'Category badlein');
  const location = say('Edit location', 'जगह बदलें', 'Jagah badlein');
  const edit = say('Edit issue', 'समस्या बदलें', 'Samasya badlein');
  let draft = state?.draft ?? {description: ''};
  function ask(step: Step, text: string, options: string[] = []): Reply {
    return {text, guide:{step, language, draft, options:[...options, cancel]}};
  }
  function next(): Reply {
    if (!draft.description) return ask('issue', say(
      'What happened? Describe the problem and who it affects. Leave out phone numbers and ID details.',
      'क्या समस्या है और किसे परेशानी हो रही है? फ़ोन या पहचान संख्या न लिखें।', 'Kya dikkat hai aur isse kisko pareshani ho rahi hai? Phone ya ID number mat likhiye.'));
    if (!draft.landmark) return ask('location', say(
      'Where is the problem? Give a nearby landmark or ward, such as “Ward 4, near the school gate”.',
      'समस्या कहाँ है? वार्ड या पास की कोई जगह बताएं, जैसे “वार्ड 4, स्कूल के पास”।', 'Dikkat kahan hai? Koi landmark ya ward bataiye, jaise Ward 4, school ke paas.'));
    if (!draft.category) return ask('category', say('Which category fits best?', 'सही श्रेणी चुनें।', 'Kaunsi category sahi hai?'), labels);
    return ask('review', [
      say('Here’s your draft. Nothing has been submitted.', 'यह आपका मसौदा है। अभी शिकायत जमा नहीं हुई है।', 'Ye aapki draft hai. Abhi submit nahi hui hai.'),
      draft.title, draft.description !== draft.title ? draft.description : '',
      labels[categories.indexOf(draft.category)] + ' · ' + draft.landmark,
      say('Submit here or open the form to add a photo or voice note.', 'यहीं जमा करें या फ़ोटो या आवाज़ जोड़ने के लिए फ़ॉर्म खोलें।', 'Yahin submit karein ya photo ya voice note jodne ke liye form kholein.')
    ].filter(Boolean).join('\n'), [review, edit, location, change]);
  }
  const submit = /\bsubmit\b.*\b(?:grievance|complaint|shikayat)\b|(?:grievance|complaint|shikayat|शिकायत).*(?:submit|jama|जमा|भेजो)/.test(q)
    || (!!state && /^(?:please )?submit(?: it| this| now| karo| kar do| kardo| krdo)?$/.test(q));
  if (!state) {
    const intent = /(?:\b(?:file|filing|raise|lodge|register|submit|make|write|create|draft|new|fill|report|want|wnat|need)\b.*\b(?:complaints?|grievances?|complain|issue|problem)\b)|^(?:complaint|grievance|i want to complain|complain)\b(?!.*(?:status|track|pending|count|resolved|list))|(?:shikayat|complaint|शिकायत).*(?:karni|karna|darj|करनी|करना|दर्ज|लिख)|^(?:shikayat|शिकायत)$/.test(q);
    if ((!intent && !submit) || /\b(?:already|previously|how many|track|status|don't|do not)\b/.test(q)) return;
    const detail = input.match(/(?:complaint|grievance|complain|issue|problem)\s*(?:about\s+|regarding\s+|for\s+|[:–-]\s*)(.+)/i)?.[1]?.trim();
    if (detail) draft = describe(detail);
    if (submit && !/^(how|kaise|कैसे)/.test(q)) return next();
    return ask('choice', say('Would you like me to fill the complaint form for you? I can also walk you through the steps. You decide when to submit.',
      'क्या मैं आपके लिए शिकायत फ़ॉर्म भरूँ या तरीका बताऊँ? फ़ॉर्म आप खुद जमा करेंगे।', 'Kya main aapki complaint ka form bhar doon ya steps bataun? Submit aap khud karenge.'), [fill, help]);
  }
  if (/^(cancel|stop|exit|never mind|no|no thanks|रद्द करें|रद्द|नहीं|nahi)$/.test(q))
    return {text:say('Draft cancelled. Nothing was submitted.', 'मसौदा रद्द किया। शिकायत जमा नहीं हुई।', 'Draft cancel ho gayi. Complaint submit nahi hui.')};
  if (submit) return next();
  if (state.step === 'choice') {
    if (/guide|steps|instructions|manually|myself|तरीका|बताएं|^2$/.test(q))
      return ask('choice', say('1. Open Lodge Grievance.\n2. Add a short title, describe the issue and check the category.\n3. Enter a landmark. You can attach a photo or voice note.\n4. Review and select Submit Grievance. Check progress in Track Complaints.',
        '1. Lodge Grievance खोलें।\n2. शीर्षक, समस्या और श्रेणी भरें।\n3. जगह लिखें। चाहें तो फ़ोटो या आवाज़ जोड़ें।\n4. जाँचकर Submit Grievance दबाएँ। स्थिति Track Complaints में देखें।', 'Lodge Grievance kholiye, title aur dikkat likhiye, category aur jagah check kijiye. Photo ya voice note bhi jod sakte hain. Submit Grievance dabaiye aur Track Complaints mein status dekhiye.'), [fill]);
    if (/^(yes|yeah|sure|ok|please|fill|form bhar|auto|go ahead|haan|ha|हाँ|हां|फ़ॉर्म|फॉर्म|1$)/.test(q)) return next();
  }
  if (state.step === 'review') {
    if ([review.toLowerCase(),'yes','ok','open','haan','हाँ','हां'].includes(q)) return {text:'',open:draft};
    if (q === location.toLowerCase()) draft = {...draft, landmark:undefined};
    else if (q === change.toLowerCase()) draft = {...draft, category:undefined};
    else if (q === edit.toLowerCase()) draft = {...draft, description:'', title:undefined, category:undefined};
    return next();
  }
  if (state.step === 'category') {
    draft = {...draft, category:categories[labels.findIndex(c => c.toLowerCase() === q)]};
  } else if (state.step === 'location') {
    if (q.length < 2 || input.length > 200) return ask('location', say('Please give a short landmark (2–200 characters).','कृपया 2–200 अक्षरों में जगह लिखें।', 'Chhota sa landmark bataiye, 2 se 200 characters mein.'));
    draft = {...draft, landmark:input};
  } else {
    if (q.length < 4) return ask('issue', say('Please describe the problem in a few words.', 'समस्या कुछ शब्दों में बताएं।', 'Dikkat kuch shabdon mein bataiye.'));
    const details = describe(input);
    draft = {...details, landmark:details.landmark || draft.landmark};
  }
  return next();
}
