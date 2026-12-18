/**
 * Job Agent — Content Script
 * 
 * ROLE: ATOMIC DOM WORKER + PERSISTENT IN-PAGE HUD
 * - Each message handler performs ONE atomic DOM action and returns immediately
 * - No long loops or timers here — orchestration lives in background.js
 * - In-page Dock & HUD overlay show live status and progress
 */

// ─── Utilities ────────────────────────────────────────────────────────────────

function $(sel, root = document) { return root.querySelector(sel); }
function $$(sel, root = document) { return Array.from(root.querySelectorAll(sel)); }

function getExtensionRuntime() {
  try {
    return typeof chrome !== 'undefined' && chrome.runtime?.id ? chrome.runtime : null;
  } catch {
    return null;
  }
}

function showContextRefreshNotice() {
  const status = document.getElementById('ja-dock-status');
  const dock = document.getElementById('ja-dock');
  const apBtn = document.getElementById('ja-dock-ap');
  const resumeBtn = document.getElementById('ja-dock-resume');
  const stopBtn = document.getElementById('ja-dock-stop');
  if (status) {
    status.textContent = 'Extension reloaded — refresh this tab to reconnect.';
    status.style.color = '#f59e0b';
  }
  if (apBtn) apBtn.style.display = 'none';
  if (resumeBtn) resumeBtn.style.display = 'none';
  if (stopBtn) stopBtn.style.display = 'none';
  if (dock) dock.style.borderColor = 'rgba(245,158,11,0.9)';
}

function sendExtensionMessage(message) {
  const runtime = getExtensionRuntime();
  if (!runtime) {
    showContextRefreshNotice();
    return Promise.resolve(null);
  }
  try {
    return Promise.resolve(runtime.sendMessage(message)).catch(error => {
      if (/extension context invalidated|context.*invalidated/i.test(String(error?.message || error))) {
        showContextRefreshNotice();
      }
      return null;
    });
  } catch (error) {
    showContextRefreshNotice();
    return Promise.resolve(null);
  }
}

function findOne(selectors, root = document) {
  for (const s of selectors) {
    try {
      const el = root.querySelector(s);
      if (el) return el;
    } catch {}
  }
  return null;
}

function isVisible(el) {
  if (!el) return false;
  try {
    const style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) === 0) {
      return false;
    }
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return false;
    return true;
  } catch {
    return false;
  }
}

function safeClick(el) {
  if (!el) return false;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  } catch {
    try { el.scrollIntoView(); } catch {}
  }
  const opts = { bubbles: true, cancelable: true, view: window };
  try { el.dispatchEvent(new PointerEvent('pointerdown', opts)); } catch {}
  try { el.dispatchEvent(new MouseEvent('mousedown', opts)); } catch {}
  try { el.dispatchEvent(new PointerEvent('pointerup', opts)); } catch {}
  try { el.dispatchEvent(new MouseEvent('mouseup', opts)); } catch {}
  try {
    el.click();
  } catch {
    try { el.dispatchEvent(new MouseEvent('click', opts)); } catch {}
  }
  return true;
}

function setVal(el, val) {
  if (!el || val === undefined || val === null) return false;
  const str = String(val);
  el.focus();
  // Use the control's own native setter. Calling the input setter on a select
  // throws and prevents saved dropdown answers from reaching the form.
  const prototype = el instanceof HTMLSelectElement ? window.HTMLSelectElement.prototype
    : el instanceof HTMLTextAreaElement ? window.HTMLTextAreaElement.prototype
    : el instanceof HTMLInputElement ? window.HTMLInputElement.prototype
    : null;
  const nativeValue = prototype && Object.getOwnPropertyDescriptor(prototype, 'value');
  if (nativeValue?.set) nativeValue.set.call(el, str);
  else el.value = str;
  el.dispatchEvent(new Event('input',  { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.dispatchEvent(new Event('blur',   { bubbles: true }));
  return true;
}

function normalizeLearnedQuestion(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
}

function applicationLinkKind(prompt) {
  const label = normalizeLearnedQuestion(String(prompt || '').replace(/([a-z])([A-Z][a-z])/g, '$1 $2'));
  const github = /\bgit\s*hub\b/.test(label);
  const linkedin = /\blinked\s*in\b/.test(label);
  if (github && linkedin) return 'ambiguous';
  if (github || linkedin) {
    const asksForLink = /^(?:git\s*hub|linked\s*in)$/.test(label) ||
      /\b(?:url|link|profile|account|repository|repo|username)\b/.test(label);
    return asksForLink && !/\busername\b/.test(label) ? (github ? 'github' : 'linkedin') : '';
  }
  if (/\b(?:portfolio|personal site|personal website|website)\b/.test(label)) return 'portfolio';
  return /\b(?:url|link)\b/.test(label) ? 'other' : '';
}

function getApplicationLinkKind(field) {
  const label = getApplicationFieldLabel(field);
  if (label) return applicationLinkKind(label);
  return applicationLinkKind(field.name) || applicationLinkKind(field.id);
}

function isGitHubLink(value) {
  if (typeof value !== 'string') return false;
  const link = value.trim();
  if (!/^(?:https?:\/\/)?(?:[\w-]+\.)*github\.com(?:[\/:?#]|$)/i.test(link)) return false;
  try {
    const url = new URL(/^https?:\/\//i.test(link) ? link : `https://${link}`);
    return /(^|\.)github\.com$/i.test(url.hostname);
  } catch {
    return false;
  }
}

function getApplicationFieldLabel(el) {
  const usable = value => {
    const text = String(value || '').replace(/\s+/g, ' ').trim();
    return text && !/^(custom_question|question|field)(?:[_-].*)?$/i.test(text) ? text : '';
  };
  const text = node => {
    if (!node) return '';
    const copy = node.cloneNode(true);
    copy.querySelectorAll('input, select, textarea, button, [role="combobox"], [aria-hidden="true"]')
      .forEach(child => child.remove());
    return usable(copy.innerText || copy.textContent);
  };

  const directLabel = Array.from(el.labels || []).map(text).find(Boolean);
  if (directLabel) return directLabel;

  const labelledBy = (el.getAttribute('aria-labelledby') || '').split(/\s+/)
    .map(id => text(document.getElementById(id))).filter(Boolean).join(' ');
  if (labelledBy) return labelledBy;
  const ariaLabel = usable(el.getAttribute('aria-label'));
  if (ariaLabel) return ariaLabel;
  // Many application forms (including Internshala custom questions) render the
  // prompt as a sibling or a styled div instead of a real <label> element.
  let current = el;
  for (let parent = el.parentElement, depth = 0; parent && depth < 5; current = parent, parent = parent.parentElement, depth++) {
    const semantic = Array.from(parent.querySelectorAll('legend, label, [role="label"], [class*="question" i], [class*="label" i]'))
      .filter(node => node !== el && !el.contains(node)).map(text).find(Boolean);
    if (semantic) return semantic;
    const previous = text(current.previousElementSibling);
    if (previous && previous.length <= 240) return previous;

    // Some custom fields have a plain text prompt in their field wrapper with
    // no label element/class. Use wrapper text only when it belongs to a single
    // control, excluding the control and its select options from the text.
    const controls = parent.querySelectorAll('input, select, textarea, [role="combobox"]');
    const className = typeof parent.className === 'string' ? parent.className : '';
    const isQuestionWrapper = /question|field|custom/i.test(className);
    const wrapperText = controls.length === 1 || isQuestionWrapper ? text(parent) : '';
    if (wrapperText && wrapperText.length <= 240) return wrapperText;
  }

  const describedBy = (el.getAttribute('aria-describedby') || '').split(/\s+/)
    .map(id => text(document.getElementById(id))).filter(Boolean).join(' ');
  if (describedBy) return describedBy;

  const fallback = usable(el.placeholder) || usable(el.name) || usable(el.id);
  return fallback ? fallback.replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
}

function getApplicationChoiceLabel(el) {
  return el.labels?.[0]?.innerText?.trim() ||
    (el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.innerText?.trim() : '') ||
    String(el.getAttribute('aria-label') || el.innerText || el.textContent || el.value || '').replace(/\s+/g, ' ').trim();
}

function getApplicationChoiceGroup(el) {
  const ariaRole = el.getAttribute('role');
  if (ariaRole === 'radio' || ariaRole === 'checkbox') {
    const wrapper = el.closest('fieldset, [class*="question" i], [class*="field" i], [role="group"]') || el.parentElement;
    const group = Array.from(wrapper?.querySelectorAll(`[role="${ariaRole}"]`) || []);
    if (group.length > 1) return group;
  }
  if (!['radio', 'checkbox'].includes(el.type)) return [el];
  const wrapperSelector = 'fieldset, .form-group, [class*="question" i], [class*="field" i]';
  const groupForPrompt = candidates => {
    if (candidates.length < 2) return [];
    const promptFor = option => normalizeLearnedQuestion(getApplicationGroupLabel([option], candidates));
    const prompt = promptFor(el);
    if (!prompt) return [];
    const matching = candidates.filter(option => promptFor(option) === prompt);
    return matching.length > 1 ? matching : [];
  };

  const wrapper = el.closest(wrapperSelector);
  const nearby = Array.from(wrapper?.querySelectorAll(`input[type="${el.type}"]`) || []);
  const localGroup = groupForPrompt(nearby);
  if (localGroup.length) return localGroup;
  if (nearby.length > 1) return nearby;

  if (el.name) {
    const named = $$(`input[type="${el.type}"][name="${CSS.escape(el.name)}"]`);
    const namedGroup = groupForPrompt(named);
    if (namedGroup.length) return namedGroup;
  }
  return [el];
}

function getApplicationGroupLabel(group, choicePool = group) {
  const choices = new Set(choicePool.map(el => normalizeLearnedQuestion(getApplicationChoiceLabel(el))).filter(Boolean));
  const text = node => {
    if (!node) return '';
    const copy = node.cloneNode(true);
    copy.querySelectorAll('input, select, textarea, button, [role="combobox"], label, [aria-hidden="true"]')
      .forEach(child => child.remove());
    const value = String(copy.innerText || copy.textContent || '').replace(/\s+/g, ' ').trim();
    return value.length <= 240 ? value : '';
  };

  let current = group[0];
  for (let parent = current?.parentElement, depth = 0; parent && depth < 6; current = parent, parent = parent.parentElement, depth++) {
    const previous = String(current.previousElementSibling?.innerText || current.previousElementSibling?.textContent || '')
      .replace(/\s+/g, ' ').trim();
    if (previous && !choices.has(normalizeLearnedQuestion(previous))) return previous;

    const choiceWords = new Set(Array.from(choices).flatMap(choice => choice.split(' ')));
    const prompt = Array.from(parent.querySelectorAll('legend, label, [role="label"], [class*="question" i]'))
      .map(text)
      .find(value => {
        if (!value || value.length > 240) return false;
        const words = normalizeLearnedQuestion(value).split(' ').filter(Boolean);
        return !choices.has(normalizeLearnedQuestion(value)) && !words.every(word => choiceWords.has(word));
      });
    if (prompt) return prompt;

    const controls = parent.querySelectorAll('input, select, textarea, [role="combobox"]');
    const className = typeof parent.className === 'string' ? parent.className : '';
    if (controls.length <= group.length || /question|field|custom/i.test(className)) {
      const wrapperText = text(parent);
      if (wrapperText && !choices.has(normalizeLearnedQuestion(wrapperText))) return wrapperText;
    }
  }
  return '';
}

function findInternshalaApplicationRoot() {
  const roots = $$('#application-form, #application_form, #easy_apply_modal, .apply-form, form[action*="apply" i]');
  const root = roots.find(node => isVisible(node) && node.querySelector('input, textarea, select'));
  if (root) return root;
  const submit = document.querySelector('#submit');
  return isVisible(submit) ? (submit.form || submit.closest('form, .modal-dialog, [role="dialog"]')) : null;
}

function isInternshalaQuestionRequired(field, label) {
  if (!isVisible(field) || field.disabled || field.readOnly || /\boptional\b/i.test(label)) return false;
  if (field.required || field.getAttribute('aria-required') === 'true' || field.getAttribute('data-required') === 'true' ||
      field.getAttribute('aria-invalid') === 'true') return true;
  const coverLetter = field.tagName === 'TEXTAREA' &&
    (/cover.?letter/i.test(`${field.id || ''} ${field.name || ''} ${label}`) ||
      /why should you be hired|what relevant skill or past experience/i.test(`${label} ${field.placeholder || ''}`));
  if (coverLetter) return true;
  return isInternshalaNumericAnswer(field) && /\b(?:how many|number of)\s+(?:months?|years?)\b/i.test(label) &&
    /\bexperience\b/i.test(label);
}

function isInternshalaNumericAnswer(field) {
  return field.type === 'number' || /^(numeric|decimal)$/.test(field.inputMode) ||
    /numeric value/i.test(field.placeholder || '');
}

function detectUnansweredRequiredQuestions(options = {}) {
  const unansweredRequired = [];
  const seenRequiredGroups = new Set();
  const platform = detectPlatform();
  const hostedPilot = ['lever', 'ashby', 'instahyre'].includes(platform);
  const requiredRoot = hostedPilot ? findHostedApplicationForm(platform)
    : platform === 'greenhouse' ? (findGreenhouseApplicationRoot() || document)
    : platform === 'internshala' ? findInternshalaApplicationRoot() : document;
  if (!requiredRoot) return unansweredRequired;
  const requiredControls = Array.from(new Set($$('input[required]:not([type="hidden"]):not([type="submit"]):not([type="file"]), textarea[required], select[required], [aria-required="true"], input[name*="custom_question" i], select[name*="custom_question" i], textarea[name*="custom_question" i], input[id*="custom_question" i], select[id*="custom_question" i], textarea[id*="custom_question" i]', requiredRoot)));
  if (platform === 'internshala') {
    for (const field of $$('input:not([type="hidden"]):not([type="file"]):not([type="submit"]), textarea, select', requiredRoot)) {
      if (!requiredControls.includes(field) && isInternshalaQuestionRequired(field, getApplicationFieldLabel(field))) requiredControls.push(field);
    }
  }
  requiredControls.forEach(el => {
    if ((hostedPilot || platform === 'internshala') && (!isVisible(el) || el.disabled)) return;
    if (detectPlatform() === 'greenhouse' && el.matches('[role="combobox"], [role="textbox"], [contenteditable="true"], button[aria-haspopup="listbox"], [role="checkbox"], [role="radio"]')) return;
    const isChoice = el.type === 'radio' || el.type === 'checkbox';
    const group = getApplicationChoiceGroup(el);
    if (isChoice) {
      const groupPrompt = getApplicationGroupLabel(group);
      const choiceControls = Array.from(document.querySelectorAll('input[type="radio"], input[type="checkbox"]'));
      const groupIdentity = normalizeLearnedQuestion(groupPrompt) || group.map(option =>
        option.id || `option-${choiceControls.indexOf(option)}`
      ).join(',');
      const groupKey = `${el.type}:${groupIdentity}`;
      if (seenRequiredGroups.has(groupKey)) return;
      seenRequiredGroups.add(groupKey);
      if (group.some(option => option.checked)) return;
    }
    if (!isChoice && el.value?.trim() && (platform !== 'internshala' || el.validity?.valid !== false)) return;
    const labelText = (isChoice ? getApplicationGroupLabel(group) : getApplicationFieldLabel(el)) ||
      `Required application question ${unansweredRequired.length + 1}`;
    const options = el.tagName === 'SELECT'
      ? Array.from(el.options).map(o => o.text.trim()).filter(t => t && !t.includes('Select'))
      : isChoice
        ? group.map(getApplicationChoiceLabel).filter(Boolean)
      : [];
    const type = isChoice ? `${el.type}_group`
      : platform === 'internshala' && isInternshalaNumericAnswer(el) ? 'number'
      : el.type || el.tagName.toLowerCase();
    if (!unansweredRequired.some(q => q.label === labelText)) unansweredRequired.push({ label: labelText, type, options });
  });

  // Greenhouse requires applicants to select a resume file on many boards.
  // Browser security prevents the extension from attaching a local file, so
  // report the required upload as a specific Pending item instead of clicking
  // Submit and leaving the run stalled on native validation.
  if (platform === 'greenhouse' || hostedPilot) {
    const form = hostedPilot ? requiredRoot : findGreenhouseApplicationRoot();
    for (const input of Array.from(form?.querySelectorAll('input[type="file"]') || [])) {
      const label = getApplicationFieldLabel(input) || input.getAttribute('aria-label') || input.name || 'Resume / CV';
      const wrapper = input.closest('label, fieldset, [class*="field" i], [class*="question" i]') || input.parentElement;
      const prompt = String(wrapper?.innerText || wrapper?.textContent || '').replace(/\s+/g, ' ').trim();
      const required = input.required || input.getAttribute('aria-required') === 'true' ||
        /[*✱∗]/.test(label) || /\brequired\b/i.test(prompt) ||
        (hostedPilot && /[*✱∗]/.test(prompt));
      if (isVisible(wrapper) && required && !input.files?.length && !unansweredRequired.some(question => question.label === label)) {
        unansweredRequired.push({ label, type: 'file', options: [] });
      }
    }
    const controls = Array.from(form?.querySelectorAll(
      'input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]), textarea, select, [role="combobox"], [role="textbox"], [contenteditable="true"], button[aria-haspopup="listbox"], [role="checkbox"], [role="radio"]'
    ) || []).filter(isVisible);
    for (const el of controls) {
      const isChoice = ['radio', 'checkbox'].includes(el.type) || ['radio', 'checkbox'].includes(el.getAttribute('role'));
      const group = isChoice ? getApplicationChoiceGroup(el) : [el];
      const label = isChoice ? getApplicationGroupLabel(group) : getApplicationFieldLabel(el);
      const wrapper = el.closest('[class*="field" i], [class*="question" i], fieldset, label') || el.parentElement;
      const prompt = String(wrapper?.innerText || wrapper?.textContent || '').replace(/\s+/g, ' ').trim();
      const required = el.required || el.getAttribute('aria-required') === 'true' || el.getAttribute('data-required') === 'true' ||
        /[*✱∗]/.test(label) || /[*✱∗]/.test(prompt) || /this (?:question|field) is required|\brequired\b/i.test(prompt) ||
        /custom_question/i.test(`${el.name || ''} ${el.id || ''}`);
      if (!required) continue;
      if (isChoice ? group.some(option => option.checked || option.getAttribute('aria-checked') === 'true') : readApplicationControlValue(el)) continue;
      const labelText = label || `Required application question ${unansweredRequired.length + 1}`;
      if (unansweredRequired.some(question => question.label === labelText)) continue;
      const options = isChoice ? group.map(getApplicationChoiceLabel).filter(Boolean) : getApplicationControlOptions(el);
      const isCombo = el.matches('[role="combobox"], button[aria-haspopup="listbox"]');
      const isTextbox = el.matches('[role="textbox"], [contenteditable="true"]');
      const type = isChoice
        ? (el.type === 'checkbox' || el.getAttribute('role') === 'checkbox' ? 'checkbox_group' : 'radio_group')
        : isCombo ? 'combobox' : isTextbox ? 'textarea' : el.type || el.tagName.toLowerCase();
      unansweredRequired.push({ label: labelText, type, options });
    }
  }

  // Wellfound renders Cover Letter as a required-looking textarea but may not
  // set the native required/aria-required attributes. Its validation message
  // and field label are the reliable signals; do not click Apply with it blank.
  if (detectPlatform() === 'wellfound') {
    const panel = findWellfoundApplicationPanel();
    const panelText = panel?.innerText || '';
    const noteRequired = options.includeUnansweredWellfoundInterest === true ||
      /requires that you write a note to apply|cover\s+letter\s*\*/i.test(panelText);
    if (panel && noteRequired) {
      const interestField = findWellfoundInterestField(panel);
      const fields = interestField && options.includeUnansweredWellfoundInterest === true
        ? [interestField]
        : textareas;
      for (const field of fields) {
        if (field.value?.trim()) continue;
        const label = getApplicationFieldLabel(field) || field.placeholder || 'Cover letter';
        if (!unansweredRequired.some(question => question.label === label)) {
          unansweredRequired.push({ label, type: 'textarea', options: [] });
        }
      }
    }

    // Wellfound sometimes indicates required custom fields with an asterisk
    // or validation copy instead of native required attributes. Preserve those
    // question labels/options when moving the application to Pending.
    if (panel) {
      const controls = Array.from(panel.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]), textarea, select, [role="checkbox"], [role="radio"]'))
        .filter(isVisible);
      for (const el of controls) {
        const isChoice = ['radio', 'checkbox'].includes(el.type) || ['checkbox', 'radio'].includes(el.getAttribute('role'));
        const group = isChoice && el instanceof HTMLInputElement ? getApplicationChoiceGroup(el) : [el];
        const label = isChoice ? getApplicationGroupLabel(group) : getApplicationFieldLabel(el);
        const wrapper = el.closest('[class*="question" i], [class*="field" i], fieldset, label') || el.parentElement;
        const nearbyText = String(wrapper?.innerText || wrapper?.textContent || '').replace(/\s+/g, ' ').trim();
        const wrapperControls = wrapper?.querySelectorAll('input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]), textarea, select, [role="checkbox"], [role="radio"]')?.length || 0;
        const requiredByCopy = wrapperControls <= (isChoice ? group.length : 1) &&
          /this question is required|this field is required|is required\b/i.test(nearbyText);
        const requiredByLabel = /\*/.test(label);
        if (!requiredByCopy && !requiredByLabel && el.getAttribute('aria-required') !== 'true' && !el.required) continue;
        if (isChoice ? group.some(option => option.checked || option.getAttribute('aria-checked') === 'true') : String(el.value || '').trim()) continue;
        const labelText = label || `Required application question ${unansweredRequired.length + 1}`;
        if (unansweredRequired.some(question => question.label === labelText)) continue;
        const options = el.tagName === 'SELECT'
          ? Array.from(el.options).map(option => option.text.trim()).filter(text => text && !/select/i.test(text))
          : isChoice ? group.map(getApplicationChoiceLabel).filter(Boolean) : [];
        unansweredRequired.push({ label: labelText, type: isChoice ? `${el.type || el.getAttribute('role')}_group` : el.type || el.tagName.toLowerCase(), options });
      }
    }
  }
  return unansweredRequired;
}

function captureLearnedAnswer(event) {
  const el = event.target;
  if (!(el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement)) return;
  if (el.type === 'password' || el.type === 'file' || el.type === 'hidden' || el.type === 'submit' || el.type === 'button') return;
  if (!(el.closest('form, [role="dialog"], #easy_apply_modal, .apply-form, .ia-BasePage, #application-form'))) return;

  const label = getApplicationFieldLabel(el);
  const normalizedLabel = normalizeLearnedQuestion(label);
  if (normalizedLabel.length < 3) return;
  // Keep profile/contact and sensitive answers in the verified profile or browser;
  // learned answers are only for reusable application questions.
  if (/\b(name|email|phone|mobile|address|password|resume|cv|date of birth|birth date|ssn|social security|passport|bank|account number|salary expectation)\b/.test(normalizedLabel)) return;

  let answer;
  if (el.type === 'radio') {
    if (!el.checked) return;
    const group = el.name ? Array.from(document.querySelectorAll(`input[type="radio"][name="${CSS.escape(el.name)}"]`)) : [el];
    const selected = group.find(option => option.checked) || el;
    const selectedLabel = selected.labels?.[0]?.innerText?.trim();
    answer = selectedLabel || selected.value;
  } else if (el.type === 'checkbox') {
    const group = el.name ? Array.from(document.querySelectorAll(`input[type="checkbox"][name="${CSS.escape(el.name)}"]`)) : [el];
    if (group.length > 1) {
      answer = group.filter(option => option.checked).map(option => option.labels?.[0]?.innerText?.trim() || option.value);
    } else {
      answer = el.checked;
    }
  } else {
    answer = el.tagName === 'SELECT' ? (el.selectedOptions?.[0]?.text?.trim() || el.value?.trim()) : el.value?.trim();
  }
  if (answer === '' || answer == null || (Array.isArray(answer) && !answer.length)) return;
  sendExtensionMessage({ type: 'LEARN_APPLICATION_ANSWER', platform: detectPlatform(), label, normalizedLabel, answer });
}

document.addEventListener('change', captureLearnedAnswer, true);

function detectPlatform() {
  const h = location.hostname;
  if (h.includes('linkedin.com'))    return 'linkedin';
  if (h.includes('naukri.com'))      return 'naukri';
  if (h.includes('indeed.'))         return 'indeed';
  if (/(^|\.)internshala\.com$/i.test(h) && !/(^|\.)trainings\.internshala\.com$/i.test(h)) return 'internshala';
  if (/(^|\.)wellfound\.com$/i.test(h)) return 'wellfound';
  if (h.includes('greenhouse.io'))   return 'greenhouse';
  if (h.includes('lever.co'))        return 'lever';
  if (h === 'jobs.ashbyhq.com')      return 'ashby';
  if (h === 'apply.workable.com' || h === 'jobs.workable.com') return 'workable';
  if (/^(?:www\.)?instahyre\.com$/i.test(h)) return 'instahyre';
  return 'generic';
}

function getInstahyrePosting(value = location.href) {
  try {
    const url = new URL(value, location.href);
    const id = url.pathname.match(/^\/job-(\d+)(?:-[^/]+)?\/?$/i)?.[1];
    if (url.protocol === 'https:' && /^(?:www\.)?instahyre\.com$/i.test(url.hostname) && id) {
      return { id, url: url.href };
    }
  } catch {}
  return null;
}

function openInstahyrePreview(expectedJob, excludedTitles = [], expectedUrl) {
  if (detectPlatform() !== 'instahyre' || !/^\/candidate\/opportunities\/?$/.test(location.pathname)) {
    return { clicked: false };
  }
  if (expectedUrl && !checkInstahyreSearchView(expectedUrl).ready) return { clicked: false, wrongView: true };
  const existing = getInstahyreInlinePreview();
  if (existing) {
    return { clicked: false, alreadyOpen: !expectedJob || existing.job.id === expectedJob.id };
  }
  const controls = $$('a, button, [role="button"]').filter(el =>
    /^view job\s*[»›]?$/i.test((el.innerText || el.textContent || '').trim()) &&
    isVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true'
  );
  const expected = expectedJob && normalizeLearnedQuestion(`${expectedJob.company} ${expectedJob.title}`);
  const control = expected ? controls.find(button => {
    for (let card = button.parentElement; card && card !== document.body; card = card.parentElement) {
      const local = controls.filter(candidate => card.contains(candidate));
      if (local.length > 1) break;
      if ($$('h2, h3, h4, h5, a, span, div', card).some(node =>
        isVisible(node) && normalizeLearnedQuestion(node.innerText || node.textContent) === expected)) return true;
    }
    return false;
  }) : controls.find(button => {
    const card = button.closest('[id="employer-profile-opportunity"]');
    if (!card) return true;
    return !$$('h1, h2, h3, h4, h5, [role="heading"]', card).some(heading =>
      excludedTitles.includes(normalizeLearnedQuestion(heading.innerText || heading.textContent)));
  });
  return { clicked: !!control && safeClick(control), exhausted: !control };
}

const INSTAHYRE_SELECTED = '[aria-selected="true"], [aria-current="page"], [aria-current="true"], .active, .selected';

function checkInstahyreSearchView(expectedUrl, restore = false) {
  const expected = new URL(expectedUrl);
  const current = new URL(location.href);
  if (detectPlatform() !== 'instahyre' || current.origin !== expected.origin || current.pathname !== expected.pathname) return { ready: false };
  const searchTab = $$('a, button, [role="tab"], [ng-click], [data-ng-click], [ui-sref]').find(el =>
    isVisible(el) && /^search results(?:\s+[\d,]+)?$/i.test((el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()));
  // Pagination and Instahyre's shadow-fetch flag can change within one search.
  for (const key of ['page', 'offset', 'fetchShadow']) {
    expected.searchParams.delete(key);
    current.searchParams.delete(key);
  }
  expected.searchParams.sort();
  current.searchParams.sort();
  const sameFilters = expected.search === current.search;
  const showingSearch = $$('h1, h2, h3, h4, p, [role="heading"]', document).some(el =>
    isVisible(el) && /\b(?:that )?match your search\b/i.test(el.innerText || el.textContent));
  if (sameFilters && (showingSearch || searchTab?.matches(INSTAHYRE_SELECTED) || searchTab?.parentElement?.matches(INSTAHYRE_SELECTED) ||
      searchTab?.closest('li')?.matches(INSTAHYRE_SELECTED))) return { ready: true };
  if (restore && searchTab && !getInstahyreInlinePreview() &&
      (sameFilters || current.searchParams.get('search') !== 'true')) {
    return { ready: false, restoring: safeClick(searchTab) };
  }
  return { ready: false };
}

function instahyreSearchPagination(expectedUrl, advance, recoveryFromPage) {
  if (!expectedUrl || !checkInstahyreSearchView(expectedUrl).ready) return {};
  const previewOpen = !!getInstahyreInlinePreview();
  if (advance && previewOpen) return {};
  const view = { url: location.href, previewOpen };
  const label = el => (el.innerText || el.textContent || '').trim();
  const selector = 'a, button, [role="button"], [aria-current="page"]';
  const controls = $$(selector).filter(isVisible);
  const currents = controls.filter(el => /^\d+$/.test(label(el)) &&
    (el.matches(INSTAHYRE_SELECTED) || el.parentElement?.matches(INSTAHYRE_SELECTED)));
  for (const current of currents) {
    for (let group = current.parentElement; group && group !== document.body; group = group.parentElement) {
      const pagination = $$(selector, group).filter(isVisible);
      const next = pagination.find(el => /^next\s*[»›]?$/i.test(label(el)));
      if (!next && !pagination.some(el => /^(?:[«‹]\s*)?prev(?:ious)?$/i.test(label(el)))) continue;
      const page = Number(label(current));
      const cards = $$('[id="employer-profile-opportunity"]').filter(isVisible)
        .map(card => card.querySelector('h1, h2, h3, h4, h5, [role="heading"]')).filter(Boolean).map(label);
      const clicked = advance && (recoveryFromPage == null || recoveryFromPage === page) &&
        !!next && !next.closest('[disabled], [aria-disabled="true"], .disabled') && safeClick(next);
      return { ...view, page, cards, clicked };
    }
  }
  return view;
}

function closeInstahyrePreview(jobId, fallback) {
  const preview = getInstahyreInlinePreview();
  if (!preview) return { closed: true };
  if (preview.job.id !== jobId) return { closed: false };
  const dialog = preview.panel.closest('[role="dialog"], [aria-modal="true"], .modal, .ngdialog') || preview.panel;
  const closeControls = '[data-dismiss="modal"], [data-bs-dismiss="modal"], .modal-close, .close-modal, .ngdialog-close';
  const close = $$(`button, [role="button"], a, ${closeControls}`, dialog).find(el => isVisible(el) &&
    (el.matches(closeControls) || /^(?:close(?: (?:preview|dialog|modal))?|dismiss|[×✕✖])$/i.test(
      (el.getAttribute('aria-label') || el.getAttribute('title') || el.textContent || '').trim())));
  if (fallback) {
    // Bootstrap handles outside clicks on the modal wrapper, while ngDialog
    // handles them on its overlay. Click only an overlay tied to this preview.
    const overlay = dialog.querySelector('.ngdialog-overlay') ||
      (dialog.matches('.modal') && !dialog.classList.contains('modal-static') ? dialog : null);
    if (overlay && isVisible(overlay)) safeClick(overlay);
  } else if (close) safeClick(close);
  else dialog.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Escape', code: 'Escape', keyCode: 27, which: 27, bubbles: true, cancelable: true,
  }));
  return { closed: !getInstahyreInlinePreview() };
}

function getInstahyreAppliedTab() {
  if (detectPlatform() !== 'instahyre' || !/^\/candidate\/opportunities\/?$/.test(location.pathname)) return null;
  return $$('a, button, [role="tab"], [ng-click], [data-ng-click], [ui-sref]').find(el => isVisible(el) &&
    /^applied jobs(?:\s*\(?[\d,]+\)?)?$/i.test((el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim())) || null;
}

function isInstahyreAppliedTabSelected(tab) {
  if (!tab) return false;
  const selected = '[aria-selected="true"], [aria-current="page"], [aria-current="true"], .active, .selected';
  const query = new URLSearchParams(location.search);
  return tab.matches(selected) || tab.parentElement?.matches(selected) || tab.closest('li')?.matches(selected) ||
    query.get('status') === '1' || query.get('applied') === 'true';
}

function inspectInstahyreAppliedJobs(job) {
  if (!job?.title || !job?.company || getInstahyreInlinePreview()) return { checked: false };
  const tab = getInstahyreAppliedTab();
  if (!tab) return { checked: false };
  if (!isInstahyreAppliedTabSelected(tab)) return { checked: false };
  const confirmed = hasInstahyreAppliedCard(job);
  return { checked: true, submitted: confirmed, evidence: confirmed ? 'Instahyre lists this company and role under Applied jobs' : '' };
}

const INSTAHYRE_APPLIED_LABEL = /^(?:already applied|applied(?:\s*[·•-]?\s+(?:today|yesterday|just now|on .+|\d.+))?)[.!]?$/i;

function hasInstahyreAppliedCard(job) {
  const title = normalizeLearnedQuestion(job.title);
  const company = normalizeLearnedQuestion(job.company);
  if (!title || !company) return false;
  return $$('[id="employer-profile-opportunity"]').some(card => {
    if (!isVisible(card)) return false;
    const fields = $$('h1, h2, h3, h4, h5, [role="heading"], a, span, div, button, [role="status"]', card)
      .filter(isVisible).map(el => (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim());
    if (!fields.some(text => INSTAHYRE_APPLIED_LABEL.test(text))) return false;
    const labels = fields.map(normalizeLearnedQuestion);
    return labels.includes(`${company} ${title}`) || labels.includes(`${title} ${company}`) ||
      (labels.includes(title) && labels.includes(company));
  });
}

function getInstahyreInlinePreview() {
  if (detectPlatform() !== 'instahyre' || !/^\/candidate\/opportunities\/?$/.test(location.pathname)) return null;
  const label = node => (node.value || node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
  const actions = $$('button, a, [role="button"], input[type="submit"]').filter(el =>
    (/^(?:apply|apply now)$/i.test(label(el)) || INSTAHYRE_APPLIED_LABEL.test(label(el))) && isVisible(el));
  for (const apply of actions) {
    const alreadyApplied = INSTAHYRE_APPLIED_LABEL.test(label(apply));
    const panel = findInstahyrePreviewPanel(apply, alreadyApplied);
    if (!panel) continue;
    const text = panel.innerText || '';
    const lines = text.split('\n').map(line => line.trim()).filter(Boolean);
    const heading = $$('h1, h2, h3, h4, [class*="job-title" i], [class*="job_title" i]', panel)
      .find(node => isVisible(node) && label(node) && !/^(?:job description|your instamatch score)$/i.test(label(node)));
    const atGlance = lines.find(line => / at a glance$/i.test(line));
    const companyName = atGlance?.replace(/ at a glance$/i, '').trim();
    const companyIndex = companyName ? lines.indexOf(companyName) : -1;
    const title = heading ? label(heading) : companyIndex > 0 ? lines[companyIndex - 1] : '';
    const company = companyName ||
      (title ? lines[lines.indexOf(title) + 1] : '');
    if (!title || !company || title.length > 160 || company.length > 100 || title === company) continue;
    const id = `inline:${normalizeLearnedQuestion(company)}:${normalizeLearnedQuestion(title)}`;
    return { panel, apply, alreadyApplied, job: { id, title, company, url: location.href, inline: true } };
  }
  return null;
}

function findInstahyrePreviewPanel(apply, alreadyApplied) {
  for (let panel = apply.parentElement; panel && panel !== document.body; panel = panel.parentElement) {
    const text = panel.innerText || '';
    if (/\bsearch results\b/i.test(text)) break;
    if (/\bjob description\b/i.test(text) && /\bnot interested\b/i.test(text)) return panel;
    // Company-site applications replace the regular Apply and Not interested footer.
    if (alreadyApplied && /\bat a glance\s*$/im.test(text) &&
        (/\bvia company site\b/i.test(text) || /\bjob description\b/i.test(text))) return panel;
  }
  return null;
}

function applyToInstahyrePreview(expectedId) {
  const preview = getInstahyreInlinePreview();
  if (!preview || preview.job.id !== expectedId) return { clicked: false };
  if (preview.alreadyApplied) return { alreadyApplied: true };
  if (preview.apply.disabled || preview.apply.getAttribute('aria-disabled') === 'true') return { clicked: false };
  const formFields = $$('form textarea, form input[type="file"], form input[required], form select', preview.panel);
  if (formFields.some(field => field.type !== 'hidden' && !field.disabled &&
      !field.closest('[hidden], [aria-hidden="true"], [inert]') && isVisible(field))) {
    return { clicked: false, needsReview: true };
  }
  return { clicked: safeClick(preview.apply) };
}

function getHostedPosting(platform, value = location.href) {
  try {
    const url = new URL(value, location.href);
    const hostMatches = platform === 'ashby' ? url.hostname === 'jobs.ashbyhq.com' : /^jobs\.(?:eu\.)?lever\.co$/i.test(url.hostname);
    if (url.protocol !== 'https:' || !hostMatches) return null;
    const parts = url.pathname.match(/^\/([\w.-]+)\/([a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})(?:\/(apply|application|thanks))?\/?$/i);
    if (!parts) return null;
    return { id: parts[2].toLowerCase(), company: parts[1], page: parts[3], url: `${url.origin}/${parts[1]}/${parts[2]}${url.search}` };
  } catch {
    return null;
  }
}

function findHostedApplicationForm(platform) {
  if (platform === 'instahyre') {
    if (!getInstahyrePosting()) return null;
    return $$('form').find(form => isVisible(form) &&
      form.querySelector('input[type="email"], input[autocomplete="email"], input[name="email"]') &&
      $$('button, input[type="submit"]', form).some(control =>
        isVisible(control) && /^(?:apply|apply now|submit application|send application)$/i.test(
          (control.value || control.textContent || '').trim()
        ))) || null;
  }
  if (!['apply', 'application'].includes(getHostedPosting(platform)?.page)) return null;
  if (platform === 'ashby') {
    return $$('form').find(form => isVisible(form) &&
      form.querySelector('input[type="email"], input[autocomplete="email"], input[name*="email" i]') &&
      form.querySelector('button[type="submit"], input[type="submit"]')) || null;
  }
  return $$('form').find(form => isVisible(form) &&
    form.querySelector('input[name="name"]') &&
    form.querySelector('input[name="email"], input[type="email"]')) || null;
}

function getInternshalaDetailInfo() {
  if (!/\/internship\/detail\//i.test(location.pathname)) return null;
  const titleEl = findOne(['.profile_on_detail_page', '.detail_view .profile', '.detail_body .profile', 'h1', 'h2', '[role="heading"]', '[class*="internship-title" i]', '[class*="job-title" i]']) ||
    $$('h1, h2, h3, [role="heading"]').find(el => {
      const text = el.innerText?.trim() || '';
      return isVisible(el) && text.length > 3 && text.length < 180 && /\b(internship|intern|job)\b/i.test(text) && !/about the|who can apply|perks|requirements/i.test(text);
    });
  const companyEl = findOne(['a[href*="/company/"]', '.company_name', '[class*="company_name"]']);
  if (!titleEl) return null;
  return {
    index: 0,
    id: location.pathname.split('/').filter(Boolean).pop() || 'current_internship',
    title: titleEl.innerText.trim(),
    company: (companyEl?.innerText || '').trim().replace(/\s*Actively hiring$/i, ''),
    url: location.href,
  };
}

function getInternshalaProOnlyReason() {
  const controls = Array.from(document.querySelectorAll('button, a, [role="button"]'))
    .filter(el => isVisible(el));
  const proApply = controls.some(el => /\bapply\s+with\s+pro\b/i.test(
    [el.innerText, el.textContent, el.getAttribute('aria-label'), el.getAttribute('title')].filter(Boolean).join(' ')
  ));
  const proGateText = /unlock this (?:exclusive )?opportunity with pro|unlock this opportunity with pro/i
    .test(document.body?.innerText || '');
  return proApply || proGateText
    ? 'Internshala PRO-only application — skipped because applying requires PRO'
    : '';
}

function getWellfoundJobId(value = location.href) {
  try {
    const url = new URL(value, location.href);
    if (!/(^|\.)wellfound\.com$/i.test(url.hostname)) return '';
    const pathId = url.pathname.match(/^\/jobs\/(\d+)(?:-|\/|$)/i)?.[1];
    const listingSlug = url.searchParams.get('job_listing_slug') || '';
    const queryId = listingSlug.match(/^(\d+)(?:-|$)/)?.[1];
    return pathId || queryId || '';
  } catch { return ''; }
}

function isWellfoundJobDetailUrl(value = location.href) {
  return !!getWellfoundJobId(value);
}

function getGreenhouseJobId(value = location.href) {
  try {
    const url = new URL(value, location.href);
    if (!/(^|\.)greenhouse\.io$/i.test(url.hostname)) return '';
    if (/^my\.greenhouse\.io$/i.test(url.hostname)) {
      return url.pathname.match(/^\/jobs\/[^/]+\/(\d+)(?:\/|$)/i)?.[1] || '';
    }
    return url.pathname.match(/\/jobs\/(\d+)(?:\/|$)/i)?.[1] || '';
  } catch { return ''; }
}

function getCurrentGreenhouseJobId() {
  return getGreenhouseJobId() || (/^my\.greenhouse\.io$/i.test(location.hostname)
    ? String(window.__jobAgentGreenhouseSelection?.id || '') : '');
}

function findGreenhouseJobDetailRoot() {
  if (!/^my\.greenhouse\.io$/i.test(location.hostname) || !window.__jobAgentGreenhouseSelection?.id) return document;
  const isApply = el => isVisible(el) && /^(?:apply|apply now)$/i.test(String(el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim());
  const isHeading = el => isVisible(el) && String(el.innerText || el.textContent || '').trim().length > 2;
  const expected = String(window.__jobAgentGreenhouseSelection.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const overlays = $$('dialog[open], [role="dialog"], [aria-modal="true"], [class*="modal" i], [class*="drawer" i]')
    .filter(isVisible);
  const candidates = overlays.flatMap(root => {
    const headings = Array.from(root.querySelectorAll('h1, h2, [role="heading"]')).filter(isHeading);
    const actions = Array.from(root.querySelectorAll('button, a, [role="button"]')).filter(isApply);
    const matched = headings.some(heading => {
      const text = String(heading.innerText || heading.textContent || '').toLowerCase().replace(/\s+/g, ' ').trim();
      return expected && (text === expected || text.includes(expected) || expected.includes(text));
    });
    return matched && actions.length ? [root] : [];
  });
  if (candidates.length) return candidates.sort((a, b) => {
    const ar = a.getBoundingClientRect(), br = b.getBoundingClientRect();
    return ar.width * ar.height - br.width * br.height;
  })[0];

  // Some MyGreenhouse builds render the detail overlay without dialog semantics.
  // Walk upward from its Apply button and use the smallest container that also
  // contains the selected job's heading.
  for (const button of Array.from(document.querySelectorAll('button, a, [role="button"]')).filter(isApply)) {
    let root = button;
    for (let depth = 0; root && depth < 10; depth++, root = root.parentElement) {
      const heading = Array.from(root.querySelectorAll('h1, h2, [role="heading"]')).find(isHeading);
      const text = String(heading?.innerText || heading?.textContent || '').toLowerCase().replace(/\s+/g, ' ').trim();
      if (heading && expected && (text === expected || text.includes(expected) || expected.includes(text))) return root;
    }
  }
  return document;
}

function getGreenhouseCompanyFromPath(pathname = location.pathname) {
  const segments = String(pathname || '').split('/').filter(Boolean);
  const jobsIndex = segments.findIndex(segment => /^jobs$/i.test(segment));
  const isMyGreenhouse = /^my\.greenhouse\.io$/i.test(location.hostname);
  const token = isMyGreenhouse
    ? (/^\d+$/.test(segments[jobsIndex + 2] || '') ? segments[jobsIndex + 1] || '' : '')
    : jobsIndex > 0 ? segments[jobsIndex - 1] : '';
  return token.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
}

function getGreenhouseCompanyName(pathname = location.pathname) {
  const siteName = String(document.querySelector('meta[property="og:site_name"]')?.content || '').trim();
  if (siteName && !/greenhouse|careers|jobs/i.test(siteName)) return siteName;
  const named = Array.from(document.querySelectorAll('[data-company-name], [class*="company-name" i], [class*="company_name" i]'))
    .filter(isVisible).map(el => String(el.getAttribute('data-company-name') || el.innerText || '').replace(/\s+/g, ' ').trim())
    .find(value => value && value.length < 100 && !/greenhouse|careers|jobs/i.test(value));
  if (named) return named;
  const logoAlt = Array.from(document.querySelectorAll('img[alt]')).map(image => String(image.alt || '').trim())
    .find(alt => alt && /logo/i.test(alt) && !/greenhouse/i.test(alt));
  if (logoAlt) return logoAlt.replace(/\s+logo$/i, '').trim();
  return getGreenhouseCompanyFromPath(pathname);
}

function getGreenhouseCardTitle(link, card = link) {
  const heading = link?.querySelector('h1, h2, h3, [role="heading"]') || card?.querySelector('h1, h2, h3, [role="heading"]');
  const headingText = String(heading?.innerText || heading?.textContent || '').replace(/\s+/g, ' ').trim();
  if (headingText) return headingText;

  const lines = String(link?.innerText || card?.innerText || '')
    .split(/[\r\n]+/).map(line => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
  const ignored = /^(?:[A-Z0-9]|in person|remote(?:\s+only)?|hybrid|onsite|on-site|full time|part time|contract|posted\b|view job|apply(?: now)?|save)$/i;
  const line = lines.find(value => value.length > 1 && !ignored.test(value) &&
    !/^(?:[$₹€£]\s*\d|\d[.,]?\d*\s*(?:days?|weeks?|months?)\s+ago|[A-Z]{2,3}(?:,|$))/i.test(value));
  if (line) return line.slice(0, 180);

  const flat = String(link?.innerText || card?.innerText || link?.getAttribute('aria-label') || '')
    .replace(/\s+/g, ' ').trim().replace(/^[A-Z0-9]\s+(?=[A-Z])/i, '');
  const beforeMetadata = flat.split(/\s+(?:in person|remote(?:\s+only)?|hybrid|onsite|on-site|posted\s*[·•]|[$₹€£]\s*\d)/i)[0].trim();
  return (beforeMetadata || flat).slice(0, 180);
}

function findGreenhouseApplicationForm() {
  const selectors = [
    '#application form',
    'form#application_form',
    'form[id*="application" i]',
    'form[action*="/applications" i]',
    '#application_form',
  ];
  const forms = selectors.flatMap(selector => $$(selector)).filter((el, index, all) => all.indexOf(el) === index && isVisible(el));
  return forms.find(form => form.querySelector('input, textarea, select')) || null;
}

function findGreenhouseApplicationRoot() {
  const form = findGreenhouseApplicationForm();
  if (!form) return null;
  const container = form.closest('#application, [data-testid*="application" i], [class*="application-form" i], [role="dialog"]');
  return container && isVisible(container) ? container : form;
}

// Search results can keep the previous form mounted while selecting a new card.
// Record the Apply action that opened a form separately from the card selection.
let greenhouseApplyTransition = null;

function getGreenhouseApplicationJobId(form) {
  if (!form) return '';
  if (!/^my\.greenhouse\.io$/i.test(location.hostname)) return getGreenhouseJobId();
  const transition = greenhouseApplyTransition;
  if (transition && form !== transition.previousForm) {
    const routeId = getGreenhouseJobId();
    if (!routeId || routeId === transition.jobId) return transition.jobId;
  }
  return getGreenhouseJobId();
}

function readApplicationControlValue(el) {
  if (!el) return '';
  if (el instanceof HTMLInputElement && el.matches('[role="combobox"], [aria-haspopup="listbox"]')) {
    // The input value is the search query. The selected value lives beside it.
    const wrapper = el.closest('[class*="valuecontainer" i], [class*="value-container" i]') || el.parentElement?.parentElement;
    const value = wrapper?.querySelector('[class*="singlevalue" i], [class*="single-value" i], [class*="multivalue" i], [class*="multi-value" i]');
    return el.getAttribute('aria-valuetext') || value?.textContent?.trim() || '';
  }
  if ('value' in el && String(el.value || '').trim()) return String(el.value).trim();
  const value = String(el.getAttribute('aria-valuetext') || el.getAttribute('data-value') || el.getAttribute('value') ||
    el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  return /^(?:select|choose|please select)(?:\s*(?:\.{3}|…))?$/i.test(value) ? '' : value;
}

function getApplicationControlOptions(el) {
  if (el?.tagName === 'SELECT') return Array.from(el.options).map(option => option.text.trim()).filter(text => text && !/^(?:select|choose)/i.test(text));
  if (el?.type === 'radio' || el?.type === 'checkbox') return getApplicationChoiceGroup(el).map(getApplicationChoiceLabel).filter(Boolean);
  const ids = `${el?.getAttribute('aria-controls') || ''} ${el?.getAttribute('aria-owns') || ''}`.split(/\s+/).filter(Boolean);
  const roots = ids.map(id => document.getElementById(id)).filter(Boolean);
  const wrapper = el?.closest('[class*="field" i], [class*="question" i], fieldset, label');
  if (wrapper) roots.push(wrapper);
  return Array.from(new Set(roots.flatMap(root => Array.from(root.querySelectorAll('[role="option"], option, [data-value]')))))
    .map(option => String(option.innerText || option.textContent || option.getAttribute('aria-label') || option.getAttribute('data-value') || '').replace(/\s+/g, ' ').trim())
    .filter((text, index, all) => text && !/^(?:select|choose|please select)/i.test(text) && all.indexOf(text) === index);
}

const applicationComboboxSelector = '[role="combobox"], [aria-haspopup="listbox"]';

async function openApplicationChoices(el) {
  const selector = '[role="option"]:not([aria-disabled="true"])';
  const before = new Set($$(selector).filter(isVisible));
  if (el.getAttribute('aria-expanded') !== 'true') safeClick(el);
  for (let attempt = 0; attempt < 5; attempt++) {
    const ids = `${el.getAttribute('aria-controls') || ''} ${el.getAttribute('aria-owns') || ''}`.trim().split(/\s+/);
    const linked = ids.flatMap(id => Array.from(document.getElementById(id)?.querySelectorAll(selector) || [])).filter(isVisible);
    if (linked.length) return linked;
    const opened = $$(selector).filter(option => isVisible(option) && !before.has(option));
    if (opened.length) return opened;
    await new Promise(resolve => setTimeout(resolve, 60));
  }
  return [];
}

function closeApplicationChoices(el) {
  if (!/(^|\.)internshala\.com$/i.test(location.hostname)) {
    el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  }
  el.blur();
}

async function collectApplicationQuestions(options = {}) {
  const questions = detectUnansweredRequiredQuestions(options);
  if (detectPlatform() !== 'greenhouse' || !questions.some(q => q.type === 'combobox' && !q.options.length)) return questions;
  const root = findGreenhouseApplicationRoot();
  if (!root || root.querySelector('[aria-expanded="true"]')) return questions;
  for (const field of $$(applicationComboboxSelector, root).filter(isVisible)) {
    const question = questions.find(q => q.type === 'combobox' && !q.options.length && q.label === getApplicationFieldLabel(field));
    if (!question) continue;
    const choices = await openApplicationChoices(field);
    question.options = [...new Set(choices.map(getApplicationChoiceLabel).filter(Boolean))];
    if (choices[0]?.closest('[role="listbox"]')?.getAttribute('aria-multiselectable') === 'true' && question.options.length) {
      question.type = 'checkbox_group';
    }
    closeApplicationChoices(field);
  }
  return questions;
}

async function setApplicationChoiceControl(el, answer) {
  const normalize = value => normalizeLearnedQuestion(value);
  if (el?.tagName === 'SELECT') {
    const target = normalize(answer);
    const option = Array.from(el.options).find(item => item.value && !item.disabled &&
      (normalize(item.value) === target || normalize(item.text) === target));
    return !!(option && setVal(el, option.value));
  }
  let selected = false;
  for (const value of Array.isArray(answer) ? answer : [answer]) {
    const choices = await openApplicationChoices(el);
    const match = choices.find(option => normalize(getApplicationChoiceLabel(option)) === normalize(value));
    if (match && match.getAttribute('aria-selected') !== 'true') selected = safeClick(match) || selected;
    closeApplicationChoices(el);
  }
  return selected;
}

function findGreenhouseSubmitControl(form) {
  if (!form) return null;
  const actionText = el => String(el.innerText || el.textContent || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '')
    .replace(/\s+/g, ' ').trim();
  const isEnabledVisible = el => isVisible(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && el.getAttribute('data-disabled') !== 'true';
  const explicit = Array.from(form.querySelectorAll('button[type="submit"], input[type="submit"]'))
    .concat(form.id ? Array.from(document.querySelectorAll(`[form="${CSS.escape(form.id)}"]`)) : [])
    .find(isEnabledVisible);
  if (explicit) return explicit;

  const applicationRoot = form.closest('#application, [id*="application" i], [class*="application" i], [role="dialog"]') || form.parentElement;
  const candidates = Array.from(applicationRoot?.querySelectorAll('button, input[type="button"], [role="button"]') || [])
    .filter(isEnabledVisible);
  return candidates.find(button => /^(?:submit|submit application|submit your application|send application|send|apply|apply now|apply for this job)$/i.test(actionText(button))) || null;
}

function getWellfoundSubmissionEvidence() {
  const text = document.documentElement?.innerText || document.body?.innerText || '';
  const match = /\bapplication\s+(?:(?:(?:has\s+been|was)\s+)?(?:successfully\s+)?(?:sent|submitted|received)|(?:(?:has\s+been|was)\s+)?scheduled(?:\s+for\b)?)\b/i.exec(text);
  if (match) return match[0];

  // After a successful Wellfound submission, the scheduled-application panel
  // may move its heading out of the visible scroll area while showing optional
  // video-introduction prompts. This distinctive post-submit prompt is itself
  // confirmation; it is not present on the editable application form.
  const videoPrompt = /\bwant to stand out\b/i.test(text) &&
    /record a short video intro/i.test(text) &&
    /sees it with your application/i.test(text);
  return videoPrompt ? 'Wellfound displayed its post-submission video-introduction prompt' : null;
}

function getWellfoundIneligibilityReason() {
  const panelText = findWellfoundApplicationPanel()?.innerText || '';
  const text = `${panelText}\n${document.body?.innerText || ''}`;
  const locationRejected = /\bnot accepting\b/i.test(text) && /\bcurrent location\b/i.test(text);
  const locationConstraint = /\blocation\s+constraints?\b/i.test(text);
  if (locationRejected && (locationConstraint || /\bapplication/i.test(panelText))) {
    return 'Wellfound says this role is not accepting applications from your current location (location constraints).';
  }
  return '';
}

function findWellfoundApplicationPanel() {
  const hasApplyAction = panel => Array.from(panel.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]'))
    .some(button => isVisible(button) && [button.innerText, button.textContent, button.value, button.getAttribute('aria-label'), button.getAttribute('title')]
      .filter(Boolean).some(label => /^(?:apply|send application|submit application)$/i.test(label.trim())));
  const hasApplyHeading = panel => /\bapply to\s+\S+/i.test(panel.innerText || '');
  const hasFinalSendAction = panel => Array.from(panel.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]'))
    .some(button => isVisible(button) && [button.innerText, button.textContent, button.value, button.getAttribute('aria-label'), button.getAttribute('title')]
      .filter(Boolean).some(label => /^send application$/i.test(label.trim())));
  const prioritizeCurrentStage = (a, b) => {
    const finalActionPriority = Number(hasFinalSendAction(b)) - Number(hasFinalSendAction(a));
    if (finalActionPriority) return finalActionPriority;
    const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    return (ra.width * ra.height) - (rb.width * rb.height);
  };
  const candidates = $$('dialog[open], [role="dialog"], [aria-modal="true"]')
    .filter(panel => isVisible(panel) && panel !== document.body && hasApplyHeading(panel) && hasApplyAction(panel));
  const withInterest = candidates.filter(panel => /what interests you about working for this company/i.test(panel.innerText || '') &&
    Array.from(panel.querySelectorAll('textarea')).some(isVisible));
  if (withInterest.length) {
    return withInterest.sort(prioritizeCurrentStage)[0];
  }
  if (candidates.length) {
    return candidates.sort(prioritizeCurrentStage)[0];
  }

  // Fallback for Wellfound layouts without a semantic dialog. Start from a
  // visible application textarea (never a search-page field), then stop at
  // the smallest non-page ancestor containing both the form heading and its
  // submit control. This prevents promoted cards elsewhere in the page from
  // becoming the company identity.
  const controls = $$('textarea, input:not([type="hidden"]):not([type="submit"]):not([type="button"]):not([type="file"]), select, [role="checkbox"], [role="radio"]')
    .filter(isVisible);
  for (const control of controls) {
    if (control instanceof HTMLInputElement && /^(search|email|password|checkbox|radio)$/i.test(control.type)) continue;
    const ancestors = [];
    for (let panel = control.parentElement, depth = 0; panel && panel !== document.body && panel !== document.documentElement && depth < 12; panel = panel.parentElement, depth++) {
      if (hasApplyAction(panel) && hasApplyHeading(panel)) ancestors.push(panel);
    }
    if (ancestors.length) {
      return ancestors.sort(prioritizeCurrentStage)[0];
    }
  }
  return null;
}

function findWellfoundInterestField(panel = findWellfoundApplicationPanel()) {
  if (!panel) return null;
  const textareas = Array.from(panel.querySelectorAll('textarea')).filter(isVisible);
  const promptPattern = /what interests you about working for this company/i;
  const labelled = textareas.find(field => promptPattern.test(getApplicationFieldLabel(field)));
  if (labelled) return labelled;

  // Wellfound sometimes renders the prompt as plain text rather than a label.
  for (const field of textareas) {
    for (let parent = field.parentElement, depth = 0; parent && parent !== panel && depth < 6; parent = parent.parentElement, depth++) {
      const controls = parent.querySelectorAll('textarea');
      const text = String(parent.innerText || parent.textContent || '').replace(/\s+/g, ' ');
      if (controls.length === 1 && promptPattern.test(text)) return field;
    }
  }

  // The interest prompt precedes its textarea in Wellfound's application
  // form. Match by document order when the site omits label associations.
  if (promptPattern.test(panel.innerText || '') && textareas.length) {
    const promptNode = Array.from(panel.querySelectorAll('label, [role="label"], p, div, h1, h2, h3, h4, span'))
      .find(node => isVisible(node) && promptPattern.test(String(node.innerText || node.textContent || '').trim()));
    if (promptNode) {
      const following = textareas.find(field => promptNode.compareDocumentPosition(field) & Node.DOCUMENT_POSITION_FOLLOWING);
      if (following) return following;
    }
    return textareas[0];
  }
  return null;
}

function getWellfoundApplicationIdentity(panel = findWellfoundApplicationPanel()) {
  if (!panel) return { company: '', roleTitle: '' };
  const text = String(panel.innerText || '').replace(/\r/g, '');
  const applyToMatch = text.match(/\bapply to\b\s*:?\s*([^\n]+)/i);
  const companyLinks = Array.from(panel.querySelectorAll('a[href*="/company/"], a[href*="/companies/"]'))
    .filter(link => isVisible(link) && String(link.innerText || '').trim());
  const applyCompany = String(applyToMatch?.[1] || '').trim();
  const matchingLink = companyLinks.find(link => String(link.innerText || '').trim().toLowerCase() === applyCompany.toLowerCase());
  const company = applyCompany || String(matchingLink?.innerText || companyLinks[0]?.innerText || '').trim();

  let roleTitle = Array.from(panel.querySelectorAll('h1, h2, h3, [role="heading"]'))
    .filter(isVisible)
    .map(node => String(node.innerText || node.textContent || '').trim())
    .find(title => title.length > 5 && title.length < 180 && !/^(search for jobs|job search|discover|your application|about the company|application)$/i.test(title) && title.toLowerCase() !== company.toLowerCase()) || '';
  if (!roleTitle && applyToMatch) {
    const lines = text.slice(applyToMatch.index + applyToMatch[0].length).split('\n').map(line => line.trim()).filter(Boolean);
    roleTitle = lines.find(line => line.toLowerCase() !== company.toLowerCase() && line.length > 5 && line.length < 180 &&
      !/^(location|remote work policy|job type|visa sponsorship|relocation|experience|skills|your application|\$|₹|€|£)/i.test(line)) || '';
  }
  return { company, roleTitle };
}

// ─── COMMAND: scan_jobs ───────────────────────────────────────────────────────

function scanJobs(platform, expectedUrl, restore) {
  const p = platform || detectPlatform();

  if (p === 'instahyre') {
    if (expectedUrl) {
      const view = checkInstahyreSearchView(expectedUrl, restore);
      if (!view.ready) return { jobs: [], restoring: view.restoring };
    }
    const preview = getInstahyreInlinePreview();
    if (preview) return { jobs: [preview.job] };
    const current = getInstahyrePosting();
    if (current) return { jobs: [{ ...current, title: $('h1')?.textContent?.trim() || document.title.trim() }] };
    const jobs = new Map();
    for (const link of $$('a[href]')) {
      if (!isVisible(link)) continue;
      const posting = getInstahyrePosting(link.href);
      if (!posting || jobs.has(posting.id)) continue;
      const card = link.closest('article, [class*="job-card" i], [class*="opportunity" i]');
      const title = (card?.querySelector('h2, h3, h4')?.textContent || link.textContent).trim();
      jobs.set(posting.id, { ...posting, title: title && !/^view job/i.test(title) ? title : 'Instahyre listing' });
    }
    return { jobs: [...jobs.values()] };
  }

  if (['lever', 'ashby'].includes(p)) {
    const current = getHostedPosting(p);
    if (current) {
      const detail = getJobDetail(p);
      return { jobs: detail.loaded ? [detail] : [] };
    }
    const board = location.pathname.match(/^\/([\w.-]+)\/?$/)?.[1];
    if (!board) return { jobs: [] };
    const jobs = new Map();
    for (const link of $$(p === 'ashby' ? 'a[href]' : 'a.posting-title[href], .posting a[href]')) {
      const posting = getHostedPosting(p, link.href);
      const title = (link.querySelector('h5, h4, h3, h2')?.textContent || link.textContent).trim();
      if (!posting || posting.page || posting.company !== board || !title || /^apply(?: now)?$/i.test(title)) continue;
      if (!jobs.has(posting.id)) jobs.set(posting.id, { ...posting, title });
    }
    return { jobs: [...jobs.values()] };
  }

  if (p === 'greenhouse') {
    const detail = getJobDetail('greenhouse');
    const seen = new Set();
    const jobs = [];
    for (const link of $$('a[href]')) {
      let url;
      try { url = new URL(link.href, location.href); } catch { continue; }
      const id = getGreenhouseJobId(url.href);
      if (!id || seen.has(id)) continue;
      const card = link.closest('li, article, [class*="opening" i], [class*="job" i]') || link.parentElement;
      const title = getGreenhouseCardTitle(link, card);
      if (!title || title.length > 180 || /^(apply|apply now|view job|view details)$/i.test(title)) continue;
      seen.add(id);
      jobs.push({ index: jobs.length, id, title, company: getGreenhouseCompanyFromPath(url.pathname), url: url.href });
      if (jobs.length >= 100) break;
    }
    if (detail.loaded) {
      const id = getGreenhouseJobId();
      if (id && !seen.has(id)) jobs.unshift({ index: 0, id, title: detail.title, company: detail.company, url: location.href });
    }
    jobs.forEach((job, index) => { job.index = index; });
    return { jobs };
  }

  if (p === 'indeed') {
    // 1. Search results page: match all Indeed card variants across countries & layouts
    const cardSelectors = [
      'li:has([data-jk])',
      'div:has(> [data-jk])',
      '.job_seen_beacon',
      '[data-testid="slider_item"]',
      '.cardOutline',
      'div[class*="cardOutline"]',
      '.jobsearch-ResultsList > li',
      '.mosaic-provider-jobcards ul li',
      '.resultContent',
      'div[class*="jobsearch-SerpJobCard"]',
      '[data-testid*="job-card" i]',
      '[data-testid*="jobCard" i]',
      '[data-jk]',
      'a[data-jk]',
      'a[href*="jk="]',
    ];

    let cards = [];
    for (const sel of cardSelectors) {
      const found = $$(sel);
      if (found.length > 0) {
        cards = found;
        break;
      }
    }

    // Fallback: any element with data-jk attribute
    if (cards.length === 0) {
      cards = $$('[data-jk]');
    }

    if (cards.length > 0) {
      const seen = new Set();
      const jobList = [];

      for (let i = 0; i < cards.length; i++) {
        const el = cards[i];
        const link = el.querySelector('a[data-jk], h2 a, a[id^="job_"], a[id^="sj_"], a[href*="jk="], a') || (el.tagName === 'A' ? el : null);
        const jk = el.dataset?.jk || link?.dataset?.jk || el.getAttribute?.('data-jk') || link?.href?.match(/jk=([a-f0-9]+)/)?.[1] || `indeed_${i}`;
        if (seen.has(jk)) continue;
        seen.add(jk);

        const title = (
          el.querySelector('[data-testid="jobTitle"] span, .jcs-JobTitle span, h2 a span, .jobTitle span, [class*="jobTitle"], h2')?.innerText ||
          link?.innerText ||
          `Job Listing ${jobList.length + 1}`
        ).trim();

        const company = (
          el.querySelector('[data-testid="company-name"], .companyName, [class*="companyName"], span.company')?.innerText ||
          ''
        ).trim();

        jobList.push({ index: jobList.length, id: jk, title, company, url: link?.href || location.href });
        if (jobList.length >= 35) break;
      }

      if (jobList.length > 0) {
        return { jobs: jobList };
      }
    }

    // 2. Single job detail page fallback (e.g. /viewjob?jk=...)
    const singleTitle = findOne(['h1[data-testid="jobsearch-JobInfoHeader-title"]', 'h1.jobsearch-JobInfoHeader-title', 'h1']);
    if (singleTitle) {
      const singleComp = findOne(['[data-testid="inlineHeader-companyName"] a', '[data-testid="employer-name"]', '.jobsearch-JobInfoHeader-companyName']);
      return {
        jobs: [{
          index: 0,
          id: location.href.match(/jk=([a-f0-9]+)/)?.[1] || 'current_indeed_job',
          title: singleTitle.innerText.trim(),
          company: singleComp?.innerText.trim() || '',
          url: location.href
        }]
      };
    }
    return { jobs: [] };
  }

  if (p === 'linkedin') {
    const selSets = [
      '[data-occludable-job-id]',
      '.jobs-search-results__list-item',
      '.scaffold-layout__list-container li',
      'li:has(a[href*="/jobs/view/"])',
    ];
    let cards = [];
    for (const s of selSets) {
      const found = $$(s).filter(el =>
        el.querySelector('a[href*="/jobs/view/"]') || el.dataset?.occludableJobId || el.dataset?.jobId
      );
      if (found.length > 0) {
        cards = found;
        break;
      }
    }
    return {
      jobs: cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.dataset?.occludableJobId || el.dataset?.jobId || `li_${i}`,
        title: (el.querySelector('.job-card-list__title, a[aria-label], .job-card-container__link, h3')?.innerText || `Job ${i + 1}`).trim(),
        company: (el.querySelector('.job-card-container__primary-description, .job-card-container__company-name, [class*="company"]')?.innerText || '').trim(),
        url: el.querySelector('a[href*="/jobs/view/"]')?.href || location.href,
      }))
    };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple, [data-job-id]');
    return {
      jobs: cards.slice(0, 25).map((el, i) => ({
        index: i,
        id: el.dataset?.jobId || `nk_${i}`,
        title: (el.querySelector('a.title, .title, h3 a')?.innerText || `Job ${i + 1}`).trim(),
        company: (el.querySelector('.comp-name, .companyInfo a')?.innerText || '').trim(),
        url: el.querySelector('a.title')?.href || location.href,
      }))
    };
  }

  if (p === 'internshala') {
    const detailJob = getInternshalaDetailInfo();
    if (detailJob) return { jobs: [detailJob] };
    const cards = $$('.internship_meta, .individual_internship');
    const seen = new Set();
    const jobs = [];
    for (const el of cards) {
      const link = el.querySelector('a.view_detail_button, a[href*="/internship/detail/"]');
      const url = link?.href;
      if (!url) continue;
      let id;
      try { id = new URL(url).pathname.split('/').filter(Boolean).pop(); } catch {}
      const key = id || url;
      if (seen.has(key)) continue;
      seen.add(key);
      const index = jobs.length;
      jobs.push({
        index,
        id: key,
        title: ((el.querySelector('.job-title-href, .profile a') || el.querySelector('.profile, .heading_4_5'))?.innerText || '').trim(),
        company: (el.querySelector('.company_name, .heading_6, [class*="company_name"]')?.innerText || '').trim().replace(/\s*Actively hiring$/i, ''),
        url,
      });
    }
    if (jobs.length) return { jobs };

    return { jobs: [] };
  }

  if (p === 'wellfound') {
    const detail = getJobDetail('wellfound');
    // Wellfound keeps the search results mounted behind its job/application
    // overlay. Scan those cards even when the URL has job_listing_slug; returning
    // only the selected detail here made Auto-Pilot finish after one post.
    const seen = new Set();
    const jobs = [];
    for (const link of $$('a[href*="/jobs"]')) {
      let url;
      try { url = new URL(link.href, location.href); } catch { continue; }
      const id = getWellfoundJobId(url.href);
      if (!id || seen.has(id)) continue;
      const card = link.closest('article, li, [data-testid*="job" i], [class*="job-card" i], [class*="job-listing" i]') || link.parentElement?.parentElement;
      const heading = card?.querySelector('h1, h2, h3, [role="heading"]');
      const title = (heading?.innerText || link.innerText || link.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ');
      if (!title || title.length > 180 || /^(search for jobs|job search|search|jobs|discover)$/i.test(title)) continue;
      seen.add(id);
      const company = card?.querySelector('a[href*="/company/"], a[href*="/companies/"]')?.innerText?.trim() || '';
      jobs.push({ index: jobs.length, id, title, company, url: url.href });
      if (jobs.length >= 200) break;
    }

    // A directly opened job detail may have no search-card links underneath.
    // Keep that single-job use case while preferring the full results list when
    // it is present.
    if (detail?.loaded) {
      const id = getWellfoundJobId();
      if (id && !seen.has(id)) {
        jobs.unshift({ index: 0, id, title: detail.title, company: detail.company || '', url: location.href });
      }
    }
    jobs.forEach((job, index) => { job.index = index; });
    return { jobs };
  }

  return { jobs: [] };
}

// ─── COMMAND: click_job_card ──────────────────────────────────────────────────

function clickJobCard(index, jobId, platform) {
  const p = platform || detectPlatform();

  if (p === 'greenhouse') {
    if (findMyGreenhouseReceipt()) return { clicked: false, reason: 'The previous application receipt is still open.' };
    const form = findGreenhouseApplicationForm();
    if (form) {
      return { clicked: false, applicationOpen: true, jobId: getGreenhouseApplicationJobId(form) };
    }
    const links = $$('a[href]').filter(link => getGreenhouseJobId(link.href) === String(jobId || ''));
    const link = links[index] || links[0];
    if (!link) return { clicked: false, reason: 'Could not find that Greenhouse job link on this board.' };
    greenhouseApplyTransition = null;
    window.__jobAgentGreenhouseSelection = {
      id: String(jobId || ''),
      title: getGreenhouseCardTitle(link, link.closest('li, article, [class*="opening" i], [class*="job" i]') || link.parentElement),
      company: getGreenhouseCompanyFromPath(new URL(link.href, location.href).pathname),
      url: link.href,
    };
    link.removeAttribute('target');
    safeClick(link);
    return { clicked: true };
  }

  if (p === 'indeed') {
    let target = null;
    if (jobId && !jobId.startsWith('indeed_')) {
      target = document.querySelector(`[data-jk="${jobId}"] a, a[data-jk="${jobId}"], a[href*="${jobId}"]`);
    }
    if (!target) {
      const cards = $$('.job_seen_beacon, [data-testid="slider_item"], .resultContent, .cardOutline, [data-jk], li:has([data-jk])');
      target = cards[index];
    }
    if (!target) return { clicked: false };

    // Prevent Indeed from opening new tabs
    const link = target.querySelector(`a[data-jk], h2 a, a`) || target;
    if (link.getAttribute && link.getAttribute('target') === '_blank') {
      link.removeAttribute('target');
    }

    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    
    // Dispatch click on both card container and link for full React event coverage
    target.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    target.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
    target.click();

    if (link !== target) {
      link.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      link.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
      link.click();
    }
    return { clicked: true };
  }

  if (p === 'linkedin') {
    const cards = $$('[data-occludable-job-id], .jobs-search-results__list-item, li:has(a[href*="/jobs/view/"])');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a[href*="/jobs/view/"]') || card;
    link.scrollIntoView({ behavior: 'smooth', block: 'center' });
    link.click();
    return { clicked: true };
  }

  if (p === 'naukri') {
    const cards = $$('.srp-jobtuple-wrapper, article.jobTuple');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.title, a') || card;
    link.click();
    return { clicked: true };
  }

  if (p === 'internshala') {
    const cards = $$('.internship_meta, .individual_internship');
    const card = cards[index];
    if (!card) return { clicked: false };
    const link = card.querySelector('a.view_detail_button, a') || card;
    link.click();
    return { clicked: true };
  }

  if (p === 'wellfound') {
    const links = $$('a[href*="/jobs"]').filter(link => getWellfoundJobId(link.href) === String(jobId || ''));
    const link = links[index] || links[0];
    if (!link || !isWellfoundJobDetailUrl(link.href)) return { clicked: false };
    link.removeAttribute('target');
    link.scrollIntoView({ behavior: 'smooth', block: 'center' });
    link.click();
    return { clicked: true };
  }

  return { clicked: false };
}

// ─── COMMAND: get_job_detail ──────────────────────────────────────────────────

function getJobDetail(platform) {
  const p = platform || detectPlatform();

  if (p === 'instahyre') {
    const preview = getInstahyreInlinePreview();
    if (preview) return { ...preview.job, loaded: true };
    const posting = getInstahyrePosting();
    const title = $('h1')?.textContent?.trim() || document.title.trim();
    return { ...posting, title, loaded: !!(posting && title && document.readyState !== 'loading') };
  }

  if (['lever', 'ashby'].includes(p)) {
    const posting = getHostedPosting(p);
    const title = $(p === 'ashby' ? 'h1, main h2' : '.posting-headline h2, main h2, h1')?.textContent?.trim();
    return { ...posting, title, loaded: !!(posting && title) };
  }

  if (p === 'greenhouse') {
    const jobId = getCurrentGreenhouseJobId();
    if (!jobId) return { loaded: false, hasApplyBtn: false, url: location.href };
    const root = findGreenhouseJobDetailRoot();
    const titleCandidates = Array.from(root.querySelectorAll('h1, h2, [role="heading"]')).filter(isVisible).map(el => String(el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '))
      .filter(text => text.length > 2 && text.length < 180 && !/^(apply|application|job application|careers|jobs)$/i.test(text));
    const pathSlug = location.pathname.match(/\/jobs\/\d+\/([^/]+)/i)?.[1] || '';
    const slugWords = new Set(pathSlug.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1));
    const expectedTitle = String(window.__jobAgentGreenhouseSelection?.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
    const title = titleCandidates.map(text => ({ text, score: (expectedTitle && text.toLowerCase() === expectedTitle ? 1000 : 0) + text.toLowerCase().split(/[^a-z0-9]+/).filter(word => slugWords.has(word)).length }))
      .sort((a, b) => b.score - a.score)[0]?.text || pathSlug.replace(/[-_]+/g, ' ').replace(/\b\w/g, letter => letter.toUpperCase());
    const company = getGreenhouseCompanyName(location.pathname) || window.__jobAgentGreenhouseSelection?.company || '';
    const apply = Array.from(root.querySelectorAll('#apply_button, a[href="#application"], a[href*="#application"], button, a[role="button"]'))
      .find(el => isVisible(el) && /^(?:apply|apply now|apply for this job)$/i.test(String(el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim()));
    const jobContext = (root === document ? document.querySelector('main')?.innerText || document.body?.innerText : root.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 6000);
    const myGreenhouseOverlay = /^my\.greenhouse\.io$/i.test(location.hostname) && !!window.__jobAgentGreenhouseSelection?.id;
    const loaded = !!title && !/^(careers|jobs|job board)$/i.test(title) && (!myGreenhouseOverlay || (!!apply && root !== document));
    return { loaded, id: jobId, title, company, hasApplyBtn: !!apply, jobContext, url: window.__jobAgentGreenhouseSelection?.url || location.href };
  }

  if (p === 'indeed') {
    // Check right pane or main page
    const pane = findOne([
      '#jobsearch-ViewjobPaneWrapper',
      '.jobsearch-ViewJobLayout--detail',
      '.jobsearch-RightPane',
      '[data-testid="viewjob-pane"]',
      '#viewJobSSRRoot',
    ]) || document;

    const titleEl = findOne([
      '[data-testid="jobsearch-JobInfoHeader-title"]',
      'h1.jobsearch-JobInfoHeader-title',
      '[class*="jobsearch-JobInfoHeader-title"]',
      '[class*="JobInfoHeader"] h1',
      'h1',
    ], pane);

    const compEl = findOne([
      '[data-testid="inlineHeader-companyName"] a',
      '[data-testid="employer-name"]',
      '.jobsearch-JobInfoHeader-companyName',
      '[data-company-name]',
    ], pane);

    const hasApplyBtn = !!findOne([
      '#indeedApplyButton',
      '[data-testid="indeedApplyButton"]',
      '.indeed-apply-button',
      '.jobsearch-IndeedApplyButton-contentWrapper button',
      'button[data-tn-element*="apply" i]',
      'button.ia-IndeedApplyButton',
      '#jobsearch-ViewjobPaneWrapper button',
      '[class*="IndeedApply"]',
      'button[aria-label*="apply" i]',
    ], pane) || Array.from(document.querySelectorAll('button:not([disabled]), a[role="button"]')).some(b => isVisible(b) && (b.innerText || '').toLowerCase().includes('apply'));

    return {
      loaded: !!titleEl,
      title: titleEl?.innerText?.trim(),
      company: compEl?.innerText?.trim() || '',
      hasApplyBtn,
      url: location.href,
    };
  }

  if (p === 'linkedin') {
    const titleEl = findOne([
      '.job-details-jobs-unified-top-card__job-title h1',
      '.jobs-unified-top-card__job-title h1',
      'h1.t-24.t-bold',
      'h1',
    ]);
    const hasApplyBtn = !!$('.jobs-apply-button, button[aria-label*="Easy Apply" i]');
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim(), hasApplyBtn, url: location.href };
  }

  if (p === 'naukri') {
    const titleEl = findOne(['h1.jd-header-title, .jd-header-title, h1']);
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim(), url: location.href };
  }

  if (p === 'internshala') {
    const detail = getInternshalaDetailInfo();
    const apply = findOne(['#top_easy_apply_button', '#easy_apply_button', 'button[id*="easy_apply" i]', 'a[id*="easy_apply" i]']);
    return {
      loaded: !!detail || isVisible(apply),
      title: detail?.title || document.title.replace(/\s*[-|].*$/, '').trim(),
      company: detail?.company || '',
      hasApplyBtn: isVisible(apply),
      url: location.href,
    };
  }

  if (p === 'wellfound') {
    if (!isWellfoundJobDetailUrl()) return { loaded: false, hasApplyBtn: false, url: location.href };
    const isUsableTitle = el => {
      const text = (el?.innerText || el?.textContent || '').trim().replace(/\s+/g, ' ');
      return text.length >= 8 && text.length <= 180 && !/^(search for jobs|job search|search|jobs|discover|recent jobs|remote jobs|all jobs|about the job)$/i.test(text);
    };
    const headings = $$('h1, h2, h3, [role="heading"]').filter(isVisible);
    const url = new URL(location.href);
    const listingSlug = url.searchParams.get('job_listing_slug') || '';
    const pathSlug = url.pathname.match(/^\/jobs\/\d+-(.+)$/i)?.[1] || '';
    const slug = (listingSlug.replace(/^\d+-/, '') || pathSlug).toLowerCase();
    const slugWords = new Set(slug.split(/[^a-z0-9]+/).filter(word => word.length > 1));
    const titleCandidates = headings.filter(isUsableTitle).map(el => {
      const title = (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' ');
      const words = title.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length > 1);
      const score = words.reduce((total, word) => total + (slugWords.has(word) ? 1 : 0), 0);
      return { el, score };
    }).sort((a, b) => b.score - a.score);
    const titleEl = titleCandidates.find(candidate => candidate.score > 0)?.el || titleCandidates[0]?.el;
    const companyLinks = $$('a[href*="/company/"], a[href*="/companies/"]').filter(el => isVisible(el) && (el.innerText || '').trim());
    const companyEl = companyLinks[0] || null;
    const hasApplyBtn = Array.from(document.querySelectorAll('button, a[role="button"], a[href]'))
      .some(el => isVisible(el) && /^(apply|apply now|apply to this job)$/i.test((el.innerText || el.textContent || el.getAttribute('aria-label') || '').trim()));
    const jobContext = (document.querySelector('main')?.innerText || document.body?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 6000);
    return { loaded: !!titleEl, title: titleEl?.innerText?.trim() || '', company: companyEl?.innerText?.trim() || '', hasApplyBtn, jobContext, url: location.href };
  }

  return { loaded: true };
}

// ─── COMMAND: click_apply_btn ─────────────────────────────────────────────────

function clickApplyBtn(platform) {
  const p = platform || detectPlatform();
  const controlText = el => [el?.innerText, el?.textContent, el?.value, el?.getAttribute?.('aria-label'), el?.getAttribute?.('title')]
    .filter(Boolean).join(' ').toLowerCase().replace(/\s+/g, ' ').trim();
  const hasVisibleBox = el => {
    if (!el) return false;
    const style = window.getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
  };

  if (p === 'greenhouse') {
    if (!getCurrentGreenhouseJobId()) return { clicked: false, reason: 'Open a Greenhouse job posting before applying.' };
    const root = findGreenhouseJobDetailRoot();
    if (!getGreenhouseJobId() && root === document) {
      return { clicked: false, reason: 'Could not identify the selected Greenhouse listing.' };
    }
    const status = checkApplicationStatus('greenhouse');
    if (status.submitted) return { clicked: false, submitted: true, evidence: status.evidence };
    const applied = Array.from(root.querySelectorAll('button, a[role="button"]'))
      .find(el => hasVisibleBox(el) && /^(?:applied|already applied|application submitted)$/i.test(controlText(el)));
    if (applied) return { clicked: false, alreadyApplied: true };
    const apply = Array.from(root.querySelectorAll('#apply_button, a[href="#application"], a[href*="#application"], button, a[role="button"], a[href]'))
      .find(el => hasVisibleBox(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' &&
        /^(?:apply|apply now|apply for this job)$/i.test(controlText(el)));
    if (!apply) return { clicked: false, reason: 'No visible Greenhouse Apply control was found.' };
    const href = apply.getAttribute('href') || apply.closest('a')?.getAttribute('href') || '';
    if (href) {
      try {
        const target = new URL(href, location.href);
        if (!/(^|\.)greenhouse\.io$/i.test(target.hostname)) {
          return { clicked: false, external: true, reason: 'This Greenhouse post links to an external application site.' };
        }
      } catch {}
    }
    apply.removeAttribute?.('target');
    greenhouseApplyTransition = { jobId: getCurrentGreenhouseJobId(), previousForm: findGreenhouseApplicationForm() };
    safeClick(apply);
    return { clicked: true, btnText: controlText(apply), selector: 'greenhouse-apply-button' };
  }

  if (p === 'internshala') {
    const proReason = getInternshalaProOnlyReason();
    if (proReason) return { clicked: false, ineligible: true, reason: proReason };
    const internshalaApplied = Array.from(document.querySelectorAll('#top_easy_apply_button, #easy_apply_button, button, a[role="button"]'))
      .find(el => hasVisibleBox(el) && /\balready\s+applied\b/i.test(controlText(el)));
    if (internshalaApplied) return { clicked: false, alreadyApplied: true };
  }

  if (p === 'wellfound') {
    if (!isWellfoundJobDetailUrl()) return { clicked: false, reason: 'Not on a Wellfound job detail page' };
    const submissionEvidence = getWellfoundSubmissionEvidence();
    if (submissionEvidence) return { clicked: false, submitted: true, evidence: submissionEvidence };
    const ineligibilityReason = getWellfoundIneligibilityReason();
    if (ineligibilityReason) return { clicked: false, ineligible: true, reason: ineligibilityReason };
    const appliedControl = Array.from(document.querySelectorAll('button, [role="button"]'))
      .find(el => hasVisibleBox(el) && [el.innerText, el.textContent, el.value, el.getAttribute('aria-label'), el.getAttribute('title')]
        .filter(Boolean).some(label => /^(?:applied|already applied|application submitted)$/i.test(label.trim())));
    if (appliedControl) return { clicked: false, alreadyApplied: true };
    const postText = document.body?.innerText || '';
    if (/\byou\s+have\s+already\s+applied\s+(?:to|for)\s+this\s+(?:job|role)\b|\bapplication\s+already\s+submitted\b/i.test(postText)) {
      return { clicked: false, alreadyApplied: true };
    }
    const applyAtUrl = postText.match(/\b(?:(?:make sure to|please)\s+apply\s+at|apply directly\s+at)\s*:?\s*(https?:\/\/[^\s)]+)/i)?.[1];
    if (applyAtUrl) {
      try {
        const destination = new URL(applyAtUrl.replace(/[.,;]+$/, ''));
        if (!/(^|\.)wellfound\.com$/i.test(destination.hostname)) {
          return { clicked: false, external: true, reason: `This post directs applicants to ${destination.hostname}` };
        }
      } catch {}
    }
    if (/\bdo not apply (?:through|via) this platform\b|\bapply by email\b|\bapply via email\b/i.test(postText)) {
      return { clicked: false, external: true, reason: 'This post gives off-platform application instructions' };
    }
    // The primary CTA can be a sibling of <main> in Wellfound's two-column
    // layout, so search the page and select the topmost visible CTA associated
    // with the current detail card.
    const candidates = Array.from(document.querySelectorAll('button, a[role="button"], a[href]'))
      .filter(el => hasVisibleBox(el) && [el.innerText, el.textContent, el.value, el.getAttribute('aria-label'), el.getAttribute('title')]
        .filter(Boolean).some(label => /^(apply|apply now|apply to this job)$/i.test(label.trim())) && !el.disabled && el.getAttribute('aria-disabled') !== 'true')
      .sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top);
    for (const el of candidates) {
      const href = el.getAttribute('href') || el.closest('a')?.getAttribute('href');
      if (href) {
        try {
          const target = new URL(href, location.href);
          if (!/(^|\.)wellfound\.com$/i.test(target.hostname)) {
            return { clicked: false, external: true, reason: 'This Wellfound post directs applicants to an external application site' };
          }
        } catch {}
      }
      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      safeClick(el);
      return { clicked: true, btnText: controlText(el), selector: 'wellfound-apply-button' };
    }
    return { clicked: false, reason: 'No visible Wellfound Apply button found on this job' };
  }

  // 1. Check if already applied
  const alreadyMarkers = [
    '[aria-label*="Applied" i]',
    '.applied-status',
    '[data-testid*="applied" i]',
    '.jobs-apply-button--applied',
  ];
  for (const s of alreadyMarkers) {
    const el = document.querySelector(s);
    if (isVisible(el)) {
      return { clicked: false, alreadyApplied: true };
    }
  }

  if (p === 'internshala') {
    const directApply = findOne(['#top_easy_apply_button', '#easy_apply_button', 'button[id*="easy_apply" i]', 'a[id*="easy_apply" i]']);
    if (hasVisibleBox(directApply) && !directApply.disabled && directApply.getAttribute('aria-disabled') !== 'true') {
      directApply.scrollIntoView({ behavior: 'instant', block: 'center' });
      safeClick(directApply);
      return { clicked: true, btnText: controlText(directApply), selector: 'internshala-apply-button' };
    }
  }

  // Current Indeed pages expose Easy Apply as a direct SmartApply anchor.
  if (p === 'indeed') {
    const smartApplyLinks = Array.from(document.querySelectorAll(
      'a[href*="applybyapplyablejobid" i], a[href*="smartapply.indeed.com" i]'
    ));
    for (const link of smartApplyLinks) {
      const text = controlText(link);
      if (!hasVisibleBox(link) || !/\bapply\b/i.test(text) || /\b(applied|submitted)\b/i.test(text)) continue;
      link.scrollIntoView({ behavior: 'instant', block: 'center' });
      safeClick(link);
      return { clicked: true, btnText: text, selector: 'smartapply-link' };
    }
  }

  // 2. Comprehensive selector list for the apply button
  const selectors = [
    // Indeed specific selectors
    '#indeedApplyButton',
    '#indeedApplyButton button',
    '[data-testid="indeedApplyButton"]',
    '[data-testid="indeedApplyButton"] button',
    'button.ia-IndeedApplyButton',
    'div.ia-IndeedApplyButton button',
    'div[class*="IndeedApplyButton"] button',
    'button[class*="IndeedApply"]',
    'button[class*="indeedApply"]',
    '.jobsearch-IndeedApplyButton-contentWrapper button',
    '.jobsearch-IndeedApplyButton-buttonContainer button',
    '[data-tn-element="applyButton"]',
    'button[data-tn-element*="apply" i]',
    'a[data-tn-element*="apply" i]',
    '[data-testid*="apply-button" i]',
    '[data-testid*="applyButton" i]',
    'button[data-testid*="apply" i]',
    'a[data-testid*="apply" i]',
    'button[aria-label*="apply" i]',
    'a[aria-label*="apply" i]',
    // Pane-scoped buttons
    '#jobsearch-ViewjobPaneWrapper button',
    '#jobsearch-ViewjobPaneWrapper a[role="button"]',
    '.jobsearch-ViewJobLayout--detail button',
    '.jobsearch-RightPane button',
    '[data-testid="viewjob-pane"] button',
    '[data-testid="viewjob-header"] button',
    '[data-testid="viewjob-header"] a',
    '[class*="JobInfoHeader"] button',
    '[class*="JobInfoHeader"] a',
    '[class*="ViewJobButtons"] button',
    '[class*="ViewJobButtons"] a',
    // Platform defaults
    'button.jobs-apply-button',
    'button[aria-label*="Easy Apply" i]',
    'button.apply-button',
    '#easy_apply_button',
    '.easy_apply_button',
  ];

  // Try selector matching first
  for (const s of selectors) {
    for (const el of document.querySelectorAll(s)) {
      if (!hasVisibleBox(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
      const txt = controlText(el);

      // Skip non-apply utility buttons (save, share, report)
      if (!txt.includes('apply')) continue;
      if (txt.includes('save') || txt.includes('share') || txt.includes('report') || txt.includes('feedback')) continue;

      if (txt.includes('applied') || txt.includes('submitted')) {
        return { clicked: false, alreadyApplied: true };
      }

      // Check for external link (e.g. "Apply on company site")
      const href = el.getAttribute('href') || el.closest('a')?.href || '';
      if (href) {
        try {
          const u = new URL(href, location.href);
          const isOwn = u.hostname.includes('indeed.') || u.hostname.includes('linkedin.com') ||
                        u.hostname.includes(location.hostname) || u.hostname.includes('smartapply');
          if (!isOwn && (txt.includes('company site') || txt.includes('employer site') || txt.includes('external'))) {
            return { clicked: false, external: true, reason: 'Redirects to external employer site' };
          }
        } catch {}
      }

      el.scrollIntoView({ behavior: 'instant', block: 'center' });
      el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
      el.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
      el.click();
      return { clicked: true, btnText: (el.innerText || '').trim() };
    }
  }

  // 3. Fallback: scan ALL buttons and clickable links on page for "apply"
  const candidates = Array.from(document.querySelectorAll('button:not([disabled]), a[role="button"], a[href], div[role="button"]'));
  for (const el of candidates) {
    if (!hasVisibleBox(el)) continue;
    const txt = controlText(el);
    if (!txt.includes('apply')) continue;
    if (txt.includes('applied') || txt.includes('submitted')) {
      return { clicked: false, alreadyApplied: true };
    }

    // Skip utility controls
    if (txt.includes('filter') || txt.includes('sort') || txt.includes('preferences') || txt.includes('search') || txt.includes('save')) continue;

    // Check for external link
    const href = el.getAttribute('href') || el.closest('a')?.href || '';
    if (href) {
      try {
        const u = new URL(href, location.href);
        const isOwn = u.hostname.includes('indeed.') || u.hostname.includes('linkedin.com') ||
                      u.hostname.includes(location.hostname) || u.hostname.includes('smartapply');
        if (!isOwn && (txt.includes('company site') || txt.includes('employer site') || txt.includes('external'))) {
          return { clicked: false, external: true, reason: 'Redirects to external employer site' };
        }
      } catch {}
    }

    el.scrollIntoView({ behavior: 'instant', block: 'center' });
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));
    el.dispatchEvent(new MouseEvent('mouseup',   { bubbles: true, cancelable: true }));
    el.click();
    return { clicked: true, btnText: (el.innerText || '').trim() };
  }

  return { clicked: false, reason: 'No visible Apply button found on this job' };
}

// ─── COMMAND: check_modal_open ────────────────────────────────────────────────

function checkModalOpen(platform) {
  const p = platform || detectPlatform();

  if (p === 'instahyre') {
    return { open: !!findHostedApplicationForm(p), jobId: getInstahyrePosting()?.id };
  }

  if (['lever', 'ashby'].includes(p)) {
    return { open: !!findHostedApplicationForm(p), jobId: getHostedPosting(p)?.id };
  }

  if (p === 'greenhouse') {
    const form = findGreenhouseApplicationForm();
    return { open: !!form, form: form ? 'greenhouse-application' : '', jobId: getGreenhouseApplicationJobId(form) };
  }

  if (p === 'indeed') {
    // Treat Indeed's SmartApply route as an application form. Search-page text fields
    // are not application forms, so keep these selectors scoped to apply UI only.
    const isSmartApplyRoute = location.hostname.includes('smartapply.indeed.com') && location.pathname.includes('/indeedapply/');
    if (isSmartApplyRoute) return { open: true };

    const modalSelectors = [
      // The Indeed apply overlay/page
      '.ia-BasePage', '.ia-container', '#ia-container',
      '[class*="IndeedApplyWidget"]', '[class*="indeedApplyWidget"]',
      // Iframe-based apply widget
      'iframe[name*="indeedapply"]', 'iframe[src*="indeedapply"]',
      // Role-based dialog
      'div[role="dialog"]',
      // Form elements inside a modal/overlay
      '.jobsearch-IndeedApplyWidget form',
    ];
    const open = modalSelectors.some(selector => $$(selector).some(el => isVisible(el)));
    return { open };
  }

  if (p === 'linkedin') {
    const modal = findOne([
      '.jobs-easy-apply-modal',
      '.artdeco-modal[role="dialog"]',
      '.jobs-apply-form',
      '[data-test-modal-id="easy-apply-modal"]',
    ]);
    return { open: !!modal };
  }

  if (p === 'naukri') {
    const modal = findOne(['.apply-form-container', '.overlay-container', '#apply-floating-button2', 'div[class*="apply"]']);
    return { open: !!modal };
  }

  if (p === 'internshala') {
    const form = findOne(['.modal-dialog', '.apply-form', '#cover_letter_text', '#application-form', 'form#application_form', 'form[action*="apply" i]', '[id*="apply-form" i]']);
    const submit = document.querySelector('#submit');
    const availability = document.querySelector('#application-form input[type="radio"], #easy_apply_modal input[type="radio"]');
    return { open: isVisible(form) || isVisible(submit) || isVisible(availability) };
  }

  if (p === 'wellfound') {
    return { open: !!findWellfoundApplicationPanel() };
  }

  const hasForm = !!document.querySelector('div[role="dialog"] input, .modal input, form input');
  return { open: hasForm };
}

function getWellfoundApplicationState() {
  const panel = findWellfoundApplicationPanel();
  if (!panel) return { open: false, submitLabel: '', hasInterestQuestion: false };
  const action = Array.from(panel.querySelectorAll('button, input[type="submit"], input[type="button"], [role="button"]'))
    .find(button => isVisible(button) && [button.innerText, button.textContent, button.value, button.getAttribute('aria-label'), button.getAttribute('title')]
      .filter(Boolean).some(label => /^(?:apply|send application|submit application)$/i.test(label.trim())));
  const submitLabel = String(action?.innerText || action?.textContent || action?.value || action?.getAttribute('aria-label') || action?.getAttribute('title') || '').trim();
  return {
    open: true,
    submitLabel,
    hasInterestQuestion: /what interests you about working for this company/i.test(panel.innerText || '') && !!findWellfoundInterestField(panel),
    identity: getWellfoundApplicationIdentity(panel),
    questions: detectUnansweredRequiredQuestions({ includeUnansweredWellfoundInterest: true }),
  };
}

function getApplicationContext() {
  const onIndeedApply = /(^|\.)smartapply\.indeed\.com$/i.test(location.hostname) && /\/indeedapply\//i.test(location.pathname);
  if (!onIndeedApply) return { open: false, url: location.href };
  const alreadyApplied = /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(document.body?.innerText || '');
  return {
    open: true,
    alreadyApplied,
    url: location.href,
    text: (document.body?.innerText || '').slice(0, 12000),
  };
}

// ─── COMMAND: fill_form ───────────────────────────────────────────────────────

function getWorkableReviewStatus(jobId, jobTitle, nativeUrl) {
  const path = location.pathname.match(/^\/(?:[\w-]+\/)?j\/([a-z0-9]+)(?:\/(?:apply|thank-you|confirmation))?\/?$/i);
  const native = location.origin === 'https://jobs.workable.com';
  if (!native && (location.origin !== 'https://apply.workable.com' || path?.[1].toLowerCase() !== jobId)) return {};
  const form = findWorkableReviewForm(native ? jobTitle : null);
  if (native && !form && location.href !== nativeUrl) return {};
  const receipt = !form && $$('h1, h2, h3, [role="status"], [role="alert"]').some(el =>
    isVisible(el) && /^(?:thank you for applying|application submitted(?: successfully)?|your application (?:has been|was) (?:submitted|received)(?: successfully)?)[!.]?$/i.test(
      (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim()));
  return { form: !!form, submitted: !!receipt };
}

function findWorkableReviewForm(jobTitle) {
  const form = $$('form').find(candidate => isVisible(candidate) &&
    candidate.querySelector('input[type="email"]'));
  if (location.origin !== 'https://jobs.workable.com') return form;
  const expected = normalizeLearnedQuestion(jobTitle);
  const heading = $$('h1, h2, [role="heading"]').find(el => isVisible(el) &&
    /^apply for\s+/i.test((el.innerText || el.textContent || '').trim()));
  if (!heading || (expected && normalizeLearnedQuestion(heading.textContent.trim().replace(/^apply for\s+/i, '')) !== expected)) return null;
  const submit = $$('button, [role="button"]').some(el => isVisible(el) && /^submit application$/i.test(el.textContent.trim()));
  if (!submit) return null;
  return form || ($$('input[type="email"]').some(isVisible) ? document : null);
}

function fillWorkableProfile(profile, jobTitle) {
  if (location.origin !== 'https://jobs.workable.com' && (location.hostname !== 'apply.workable.com' ||
      !/^\/(?:[^/]+\/)?j\/[a-z0-9]+\/apply\/?$/i.test(location.pathname))) {
    return { error: 'Open the Workable application form first' };
  }

  const form = findWorkableReviewForm(jobTitle);
  if (!form) return { error: 'Workable application form is still loading' };

  const name = (profile.full_name || '').trim();
  const [firstName, ...lastNames] = name ? name.split(/\s+/) : [];
  const fields = new Map([
    ['first name', firstName], ['firstname', firstName], ['given name', firstName],
    ['last name', lastNames.join(' ')], ['lastname', lastNames.join(' ')], ['family name', lastNames.join(' ')],
    ['full name', name], ['name', name],
    ['email', profile.email], ['email address', profile.email],
    ['phone', profile.phone], ['tel', profile.phone], ['phone number', profile.phone],
    ['linkedin', profile.linkedin_url], ['linkedin profile', profile.linkedin_url], ['linkedin url', profile.linkedin_url],
  ]);
  let fieldsFilled = 0;
  for (const input of $$('input:not([type]), input[type="text"], input[type="email"], input[type="tel"], input[type="url"]', form)) {
    if (input.disabled || input.readOnly || input.value || !isVisible(input)) continue;
    const label = normalizeLearnedQuestion(getApplicationFieldLabel(input));
    const identity = [label, ...(!label ? [input.autocomplete, input.name, input.id].map(normalizeLearnedQuestion) : [])];
    const value = identity.map(key => fields.get(key)).find(Boolean);
    if (value && setVal(input, value)) fieldsFilled++;
  }
  const unansweredRequired = $$('input[required], textarea[required], select[required], input[aria-required="true"], textarea[aria-required="true"], select[aria-required="true"]', form)
    .filter(input => !input.disabled && !input.readOnly && input.type !== 'hidden' && isVisible(input))
    .filter(input => input.type === 'radio' ? !Array.from(input.form?.elements || []).some(other => other.name === input.name && other.checked) :
      input.type === 'checkbox' ? !input.checked : !input.value)
    .map(input => getApplicationFieldLabel(input) || (input.type === 'file' ? 'Upload required file' : input.name))
    .filter(Boolean);
  return { fieldsFilled, unansweredRequired: [...new Set(unansweredRequired)] };
}

async function fillForm(profile, savedAnswers, platform, learnedAnswers = {}, jobContext = {}) {
  if (!profile) return { fieldsFilled: 0, unansweredRequired: [] };

  const p = platform || detectPlatform();
  if (p === 'workable') {
    if (jobContext.jobId && !getWorkableReviewStatus(jobContext.jobId, jobContext.title, jobContext.nativeUrl).form) {
      return { error: 'The open Workable form does not match the queued job' };
    }
    return fillWorkableProfile(profile, jobContext.title);
  }
  const greenhouseForm = p === 'greenhouse' ? findGreenhouseApplicationRoot() : null;
  if (p === 'greenhouse' && !greenhouseForm) {
    return { error: 'Greenhouse application form is not open. Open the application form and retry.' };
  }
  if (p === 'greenhouse' && jobContext.jobId &&
      getGreenhouseApplicationJobId(findGreenhouseApplicationForm()) !== String(jobContext.jobId)) {
    return { error: 'The Greenhouse form could not be matched to the queued job.' };
  }
  const hostedPilot = ['lever', 'ashby', 'instahyre'].includes(p);
  const hostedForm = hostedPilot ? findHostedApplicationForm(p) : null;
  const hostedPosting = p === 'instahyre' ? getInstahyrePosting() : hostedPilot ? getHostedPosting(p) : null;
  if (hostedPilot && (!hostedForm || (jobContext.jobId && hostedPosting?.id !== String(jobContext.jobId)))) {
    return { error: 'The open form does not match this job.' };
  }
  const formRoot = greenhouseForm || hostedForm || document;
  let fieldsFilled = 0;
  let wellfoundNote = null;

  const fullName = profile.full_name || '';
  const names = fullName.split(' ');
  const firstName = names[0] || '';
  const lastName = names.slice(1).join(' ') || '';

  // 1. Standard text fields
  const fieldMap = [
    { keys: ['first_name', 'firstname', 'given-name', 'given_name', 'first name'], val: firstName },
    { keys: ['last_name',  'lastname',  'family-name', 'family_name', 'surname', 'last name'], val: lastName },
    { keys: ['email', 'e-mail'], val: profile.email || '' },
    { keys: ['phone', 'tel', 'mobile', 'contact number'], val: profile.phone || '' },
    { keys: ['location', 'city', 'address', 'residence', 'currently based', 'country'], val: profile.current_location || '' },
    { keys: ['notice', 'availability'], val: profile.notice_period_days == null ? '' : String(profile.notice_period_days) },
  ];

  for (const { keys, val } of fieldMap) {
    if (!val) continue;
    for (const input of $$('input:not([type="hidden"]):not([type="submit"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])', formRoot)) {
      if (input.value) continue;
      const id   = (input.id   || '').toLowerCase();
      const name = (input.name || '').toLowerCase();
      const ph   = (input.placeholder || '').toLowerCase();
      const ac   = (input.autocomplete || '').toLowerCase();
      const aria = (input.getAttribute('aria-label') || '').toLowerCase();

      if (keys.some(k => id.includes(k) || name.includes(k) || ph.includes(k) || ac.includes(k) || aria.includes(k))) {
        if (setVal(input, val)) fieldsFilled++;
      }
    }
    if (p === 'greenhouse') {
      const customChoices = $$('select, [role="combobox"], button[aria-haspopup="listbox"]', formRoot);
      for (const control of customChoices) {
        const label = getApplicationFieldLabel(control).toLowerCase();
        const identity = `${label} ${control.name || ''} ${control.id || ''} ${control.getAttribute('aria-label') || ''}`.toLowerCase();
        if (!keys.some(key => identity.includes(key)) || readApplicationControlValue(control)) continue;
        if (await setApplicationChoiceControl(control, val)) fieldsFilled++;
      }
    }
  }

  const profileLinks = {
    github: profile.github_url,
    linkedin: profile.linkedin_url,
    portfolio: profile.portfolio_url,
  };
  for (const field of $$('input:not([type]), input[type="text"], input[type="url"], textarea', formRoot)) {
    if (!isVisible(field) || field.disabled || field.readOnly || field.matches('[role="combobox"]')) continue;
    const kind = getApplicationLinkKind(field);
    const value = profileLinks[kind] || '';
    const compatibleValue = isGitHubLink(value) && kind !== 'github' ? '' : value;
    const existing = field.value.trim();
    const previousGitHubFill = (kind || field.type === 'url') && kind !== 'github' &&
      isGitHubLink(existing) && existing === String(profile.github_url || '').trim();
    if (existing && !previousGitHubFill) continue;
    if ((compatibleValue || previousGitHubFill) && setVal(field, compatibleValue) && compatibleValue) fieldsFilled++;
  }

  // Full name field if single
  if (fullName) {
    for (const input of $$('input:not([type="hidden"]):not([type="submit"])', formRoot)) {
      if (input.value) continue;
      const name = (input.name || '').toLowerCase();
      const ph   = (input.placeholder || '').toLowerCase();
      const id   = (input.id   || '').toLowerCase();
      const labeledFullName = p === 'ashby' && /^(?:full name|name|legal name)$/.test(normalizeLearnedQuestion(getApplicationFieldLabel(input)));
      if (labeledFullName || name === 'name' || name.includes('fullname') || name.includes('full_name') || ph.includes('full name') || id.includes('fullname')) {
        if (setVal(input, fullName)) fieldsFilled++;
      }
    }
  }

  // Years of experience
  const expYears = profile.years_of_experience;
  for (const input of $$('input:not([type="hidden"])', formRoot)) {
    const combo = `${input.name} ${input.id} ${input.placeholder} ${input.getAttribute('aria-label') || ''}`.toLowerCase();
    if (expYears != null && !input.value && ['total years of experience', 'years of experience', 'total experience', 'total professional experience'].includes(normalizeLearnedQuestion(getApplicationFieldLabel(input) || combo))) {
      if (setVal(input, String(expYears))) fieldsFilled++;
    }
  }

  // Cover letters, eligibility, declarations, and resume choices require an explicit user answer.

  // Apply user-saved answers from pending queue
  const savedQuestionKeys = new Set(Object.keys(savedAnswers || {}).map(normalizeLearnedQuestion));
  const reusableAnswers = Object.fromEntries(Object.entries(learnedAnswers || {})
    .filter(([label]) => !savedQuestionKeys.has(normalizeLearnedQuestion(label))));
  const answersToApply = { ...reusableAnswers, ...(savedAnswers || {}) };
  const { profileAnswerBank = [] } = await chrome.storage.local.get('profileAnswerBank');
  const profileKey = value => String(value || '').trim().toLowerCase().replace(/[?*\s]+$/, '').replace(/\s+/g, ' ');
  const entries = [
    ...profileAnswerBank.filter(entry => !savedQuestionKeys.has(normalizeLearnedQuestion(entry.label)))
      .map(entry => [entry.label, entry.answer, true]),
    ...Object.entries(answersToApply),
  ];
  for (const [label, answer, fromProfile] of entries) {
    const lc = normalizeLearnedQuestion(label);
    const fromApprovedAnswer = !Object.hasOwn(savedAnswers || {}, label);
    for (const input of $$('input:not([type="hidden"]):not([type="submit"]):not([type="file"]), select, textarea, [role="combobox"], button[aria-haspopup="listbox"], [role="textbox"], [contenteditable="true"]', formRoot)) {
      const group = getApplicationChoiceGroup(input);
      const isChoice = ['radio', 'checkbox'].includes(input.type) || ['radio', 'checkbox'].includes(input.getAttribute('role'));
      const prompt = isChoice ? getApplicationGroupLabel(group) : getApplicationFieldLabel(input);
      const aliases = (fromApprovedAnswer ? [prompt] : [
        getApplicationFieldLabel(input), prompt, ...group.map(getApplicationChoiceLabel), input.name, input.id, input.placeholder,
      ]).map(normalizeLearnedQuestion).filter(Boolean);
      if (fromProfile ? profileKey(prompt) !== profileKey(label) : !aliases.includes(lc)) continue;
      if (isGitHubLink(answer) && getApplicationLinkKind(input) !== 'github') continue;
      if (fromApprovedAnswer && !isChoice && readApplicationControlValue(input)) continue;

      if (isChoice) {
        const answerTexts = (Array.isArray(answer) ? answer : [answer]).map(value => String(value).toLowerCase());
        const optionLabel = getApplicationChoiceLabel(input);
        const optionText = optionLabel.toLowerCase();
        const isCheckbox = input.type === 'checkbox' || input.getAttribute('role') === 'checkbox';
        const selected = isCheckbox
          ? answer === true || answerTexts.includes('true') || answerTexts.includes(optionText) || answerTexts.includes(String(input.value).toLowerCase())
          : answerTexts.includes(optionText) || answerTexts.includes(String(input.value).toLowerCase());
        const checked = input.checked || input.getAttribute('aria-checked') === 'true';
        if (selected && !checked) {
          if (input instanceof HTMLInputElement) input.click();
          else safeClick(input);
          fieldsFilled++;
        }
      } else if (input.tagName === 'SELECT') {
        if (readApplicationControlValue(input) !== String(answer).trim() && await setApplicationChoiceControl(input, answer)) fieldsFilled++;
      } else if (input.matches('[role="combobox"], button[aria-haspopup="listbox"]')) {
        if (readApplicationControlValue(input) !== String(answer).trim() && await setApplicationChoiceControl(input, answer)) fieldsFilled++;
      } else if (input.matches('[role="textbox"], [contenteditable="true"]')) {
        if (setVal(input, answer)) fieldsFilled++;
      } else if (setVal(input, answer)) {
        fieldsFilled++;
      }
    }
  }

  // Draft Wellfound's company-interest note from the current job and verified
  // profile data. Do not reuse the generic AI endpoint here: it can return
  // context from the previously opened SPA listing and put the wrong company
  // into the current application.
  if (p === 'wellfound') {
    const panel = findWellfoundApplicationPanel();
    const interestField = findWellfoundInterestField(panel);
    if (interestField && /what interests you about working for this company/i.test(panel?.innerText || '')) {
      const applicationIdentity = getWellfoundApplicationIdentity(panel);
      // Do not fall back to background/listing state for the company. The
      // current modal is authoritative; if its company cannot be read, the
      // pre-submit guard will hold the application for review.
      const companyName = String(applicationIdentity.company || '').trim();
      const contextTitle = String(jobContext.jobTitle || '').trim();
      const roleTitle = applicationIdentity.roleTitle || (/^(search for jobs|job search|discover|jobs)$/i.test(contextTitle) ? '' : contextTitle);
      const profileSkills = Array.isArray(profile.skills)
        ? profile.skills.map(skill => typeof skill === 'string' ? skill : skill?.name || skill?.skill_name || '').filter(Boolean).slice(0, 3)
        : [];
      const skillsSentence = profileSkills.length
        ? ` I’d be glad to bring my knowledge of ${profileSkills.join(', ')} and keep growing with the team.`
        : ' I’d welcome the opportunity to contribute and learn from the team.';
      const draft = `I’m interested in ${companyName || 'your company'} because the ${roleTitle || 'role'} opportunity aligns with the kind of work I’m motivated to do.${skillsSentence}`;
      const existing = String(interestField.value || '').trim();
      const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const oldCompany = existing.match(/i['’]?m interested in\s+(.+?)(?=\s+because\b|[\r\n]|$)/i)?.[1] || '';
      const companyMismatch = !!(companyName && oldCompany && !normalize(oldCompany).includes(normalize(companyName)) && !normalize(companyName).includes(normalize(oldCompany)));
      const copiedListingChrome = /\b(actively hiring|promoted|reposted|custom datasets|recruiter recently active|posted\s+\d+\s+(?:day|week|month)s? ago)\b/i.test(existing);
      if (companyName && (!existing || companyMismatch || copiedListingChrome || !normalize(existing).includes(normalize(companyName)))) {
        setVal(interestField, draft);
        if (String(interestField.value || '').trim() === draft) fieldsFilled++;
      }
      const finalAnswer = String(interestField.value || '').trim();
      const finalCompany = finalAnswer.match(/i['’]?m interested in\s+(.+?)(?=\s+because\b|[\r\n]|$)/i)?.[1] || '';
      const containsListingText = /\b(actively hiring|promoted|reposted|custom datasets|recruiter recently active|posted\s+\d+\s+(?:day|week|month)s? ago)\b/i.test(finalAnswer);
      wellfoundNote = {
        required: true,
        company: companyName,
        roleTitle,
        ready: !!(companyName && finalAnswer && !containsListingText && normalize(finalCompany).includes(normalize(companyName))),
        reason: !companyName ? 'Could not read the company name from the application dialog.'
          : !finalAnswer ? 'The company-interest response is empty.'
            : containsListingText ? 'The response contains copied job-listing text.'
              : !normalize(finalCompany).includes(normalize(companyName)) ? 'The response names a different company.' : '',
      };
    } else {
      wellfoundNote = {
        // Some Wellfound listings reveal a second-stage Send application form
        // after Apply. It may contain only contact/custom fields and no company
        // interest prompt; do not block that stage on a field it does not have.
        required: false,
        company: '', roleTitle: '', ready: true, reason: '',
      };
    }
  }

  if (p === 'greenhouse') {
    const companyName = getGreenhouseCompanyName(location.pathname) || 'the company';
    const roleTitle = String(jobContext.jobTitle || getJobDetail('greenhouse').title || '').trim();
    const skillNames = Array.isArray(profile.skills)
      ? profile.skills.map(skill => typeof skill === 'string' ? skill : skill?.name || skill?.skill_name || '').filter(Boolean).slice(0, 3)
      : [];
    const skillsText = skillNames.length ? ` I’m also keen to bring my skills in ${skillNames.join(', ')} to the team.` : '';
    const answer = `I’m interested in working at ${companyName} because the ${roleTitle || 'role'} opportunity aligns with the kind of work I’m motivated to do. I’d welcome the chance to contribute to the team’s goals and continue growing through meaningful work.${skillsText}`;
    for (const field of Array.from(formRoot.querySelectorAll('textarea')).filter(isVisible)) {
      const label = getApplicationFieldLabel(field);
      if (!/what interests you about working for this company|why (?:are you interested in|do you want to work for|do you want to join|this company)|why are you interested in working at/i.test(label)) continue;
      const existing = String(field.value || '').trim();
      const existingCompany = existing.match(/interested in working at\s+(.+?)\s+because/i)?.[1] || '';
      const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      if (!existing || (existingCompany && normalize(existingCompany) !== normalize(companyName))) {
        if (setVal(field, answer)) fieldsFilled++;
      }
    }
  }

  // ── Detect UNANSWERED REQUIRED fields ──────────────────────────────────────
  const unansweredRequired = await collectApplicationQuestions();

  return { fieldsFilled, unansweredRequired, ...(wellfoundNote ? { wellfoundNote } : {}) };
}

// ─── COMMAND: scroll_modal_down ───────────────────────────────────────────────

function scrollModalDown() {
  try {
    window.scrollTo({
      top: Math.max(document.body?.scrollHeight || 0, document.documentElement?.scrollHeight || 0),
      behavior: 'smooth'
    });
    window.dispatchEvent(new Event('scroll'));
  } catch {}

  const selectors = [
    'main',
    '.ia-BasePage',
    '.ia-BasePage-component',
    '.ia-container',
    '#ia-container',
    'div[role="dialog"]',
    '.ia-Review',
    'div[class*="review" i]',
    'div[class*="modal" i]',
    'div[class*="dialog" i]',
    'form',
    '.jobsearch-ViewjobPaneWrapper',
    '[data-testid*="scrollable" i]',
    '[class*="content" i]'
  ];

  for (const sel of selectors) {
    try {
      const els = document.querySelectorAll(sel);
      for (const el of els) {
        if (!isVisible(el)) continue;
        if (el.scrollHeight > el.clientHeight) {
          el.scrollTop = el.scrollHeight;
          el.dispatchEvent(new Event('scroll', { bubbles: true }));
        }
      }
    } catch {}
  }
  return true;
}

// ─── HELPER: detectCaptcha ────────────────────────────────────────────────────

function detectCaptcha() {
  // Indeed's final review keeps Submit disabled until its reCAPTCHA checkbox is completed.
  const isIndeedReview = location.hostname.includes('indeed.com') && location.pathname.includes('/indeedapply/form/review');
  const submitControl = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
    .find(btn => /submit\s+your\s+application/i.test([btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')].filter(Boolean).join(' ')));
  // Indeed can leave the reCAPTCHA iframe mounted after the user solves it. Its enabled
  // submit control is the reliable signal that verification has finished.
  if (isIndeedReview && submitControl && !submitControl.disabled && submitControl.getAttribute('aria-disabled') !== 'true' && submitControl.getAttribute('data-disabled') !== 'true') {
    return false;
  }
  const recaptchaFrame = Array.from(document.querySelectorAll(
    'iframe[src*="recaptcha" i], iframe[src*="recaptcha.net" i], iframe[title*="recaptcha" i]'
  )).find(frame => {
    const rect = frame.getBoundingClientRect();
    return (isVisible(frame) && rect.width >= 20 && rect.height >= 20) || isIndeedReview;
  });
  const disabledSubmit = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
    .find(btn => /submit\s+your\s+application/i.test([btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')].filter(Boolean).join(' ')) &&
      (btn.disabled || btn.getAttribute('aria-disabled') === 'true' || btn.getAttribute('data-disabled') === 'true'));
  const recaptchaNotice = /protected by\s+reCAPTCHA/i.test(document.body?.innerText || '');
  if (disabledSubmit && (recaptchaFrame || (isIndeedReview && recaptchaNotice))) {
    try { (recaptchaFrame || disabledSubmit).scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch {}
    return true;
  }

  const captchaSelectors = [
    // Arkose Labs / FunCaptcha (used by Indeed)
    'iframe[src*="arkoselabs"]',
    'iframe[src*="arkose"]',
    'iframe[src*="client-api.arkoselabs.com"]',
    '#enforcementFrame',
    'iframe#fc-iframe-wrap',
    'div[id*="arkose" i]',
    'div[class*="arkose" i]',
    'div[data-testid*="arkose" i]',
    // Google reCAPTCHA
    'iframe[src*="recaptcha"]',
    'iframe[title*="recaptcha" i]',
    '.g-recaptcha',
    'div[id*="recaptcha" i]',
    'div[class*="recaptcha" i]',
    // hCaptcha
    'iframe[src*="hcaptcha"]',
    'iframe[title*="hcaptcha" i]',
    '.h-captcha',
    'div[id*="hcaptcha" i]',
    'div[class*="hcaptcha" i]',
    // Cloudflare Turnstile
    'iframe[src*="turnstile"]',
    'iframe[src*="challenges.cloudflare.com"]',
    '.cf-turnstile',
    'div[id*="turnstile" i]',
    'div[class*="turnstile" i]',
    // Indeed Generic & Custom Challenge Containers
    '[data-testid*="captcha" i]',
    'div[class*="captcha" i]',
    'div[id*="captcha" i]',
    '#captcha-container',
    '.ia-Captcha',
    'iframe[title*="challenge" i]',
    'div[class*="challenge" i]',
    'div[id*="challenge" i]'
  ];

  for (const s of captchaSelectors) {
    try {
      const els = document.querySelectorAll(s);
      for (const el of els) {
        if (!isVisible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width < 20 || rect.height < 20) continue;

        // Check if already solved
        const rcResp = document.querySelector('textarea#g-recaptcha-response, textarea[name="g-recaptcha-response"]');
        if (rcResp && rcResp.value.trim().length > 0) continue;
        const rcChecked = el.querySelector?.('.recaptcha-checkbox-checked, [aria-checked="true"]');
        if (rcChecked) continue;

        const hcResp = document.querySelector('textarea[name="h-captcha-response"]');
        if (hcResp && hcResp.value.trim().length > 0) continue;

        const cfResp = document.querySelector('input[name="cf-turnstile-response"]');
        if (cfResp && cfResp.value.trim().length > 0) continue;

        // Active, unsolved CAPTCHA detected — scroll it into view for user
        try {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        } catch {}
        return true;
      }
    } catch {}
  }
  return false;
}

function getGreenhouseAppliedCards() {
  return Array.from(document.querySelectorAll('div, article, li, section, [role="dialog"]'))
    .filter(el => {
      if (!isVisible(el)) return false;
      const text = String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      return text.length > 0 && text.length < 900 && /\bapplied\s*[·•-]\s*(?:just now|today|\d+)/i.test(text) && /\bview application\b/i.test(text);
    })
    .sort((a, b) => String(a.innerText || a.textContent || '').length - String(b.innerText || b.textContent || '').length);
}

function findMyGreenhouseReceipt() {
  if (!/^my\.greenhouse\.io$/i.test(location.hostname)) return null;
  const heading = $$('h1, h2, h3, h4, [role="heading"], p, div, span')
    .find(el => /^your application is in[.!]?$/i.test((el.innerText || el.textContent).trim()) &&
      isVisible(el));
  for (let panel = heading?.parentElement; panel && panel !== document.body; panel = panel.parentElement) {
    const text = panel.innerText || '';
    if (/\byour application has been received\b/i.test(text) && /\bview application\b/i.test(text)) {
      return panel;
    }
  }
  return null;
}

// ─── COMMAND: click_next_or_submit ────────────────────────────────────────────

function clickNextOrSubmit(platform) {
  if (['lever', 'ashby', 'instahyre'].includes(platform || detectPlatform())) {
    return { stuck: true, reason: 'Review and submit this application in the job tab.' };
  }
  // Scroll page and containers down so review content and footer buttons are rendered.
  scrollModalDown();
  if (detectCaptcha()) {
    return {
      captcha: true,
      reason: 'Human verification (CAPTCHA) detected on page. Please complete verification in your browser tab.'
    };
  }

  if ((platform || detectPlatform()) === 'greenhouse') {
    const form = findGreenhouseApplicationForm();
    if (!form) return { stuck: true, reason: 'Greenhouse application form was not found.' };
    const unansweredRequired = detectUnansweredRequiredQuestions();
    if (unansweredRequired.length) {
      return { stuck: true, reason: 'Greenhouse has unanswered required application fields.', unansweredRequired };
    }
    const submit = findGreenhouseSubmitControl(form);
    if (!submit) {
      // Some hosted Greenhouse forms render a native submit input without a
      // visible label. Use the browser's validated submit path only after all
      // required fields have been checked above.
      if (typeof form.requestSubmit === 'function' && form.checkValidity()) {
        form.requestSubmit();
        return { submitClicked: true, submitLabel: 'Application form submit', selector: 'greenhouse-form-request-submit' };
      }
      return { stuck: true, reason: 'No enabled Greenhouse application submit button was found.' };
    }
    safeClick(submit);
    return { submitClicked: true, submitLabel: String(submit.innerText || submit.textContent || submit.value || 'Submit').trim(), selector: 'greenhouse-application-submit' };
  }

  // Wellfound uses either "Apply" or "Send application" for the final action,
  // depending on the application form variant. Only click it inside the
  // verified application panel.
  if ((platform || detectPlatform()) === 'wellfound') {
    const panel = findWellfoundApplicationPanel();
    if (!panel) return { stuck: true, reason: 'Wellfound application panel was not found' };
    if (/what interests you about working for this company/i.test(panel.innerText || '')) {
      const interestField = findWellfoundInterestField(panel);
      const identity = getWellfoundApplicationIdentity(panel);
      const answer = String(interestField?.value || '').trim();
      const normalize = value => String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
      const answeredCompany = answer.match(/i['’]?m interested in\s+(.+?)(?=\s+because\b|[\r\n]|$)/i)?.[1] || '';
      const wrongCompany = !!(identity.company && answeredCompany &&
        !normalize(answeredCompany).includes(normalize(identity.company)) &&
        !normalize(identity.company).includes(normalize(answeredCompany)));
      const hasListingChrome = /\b(actively hiring|promoted|reposted|custom datasets|recruiter recently active|posted\s+\d+\s+(?:day|week|month)s? ago)\b/i.test(answer);
      if (!identity.company || !answer || wrongCompany || hasListingChrome) {
        return {
          stuck: true,
          reason: 'The Wellfound company-interest answer is blank or belongs to another listing; leaving the application open.',
          unansweredRequired: [{ label: 'What interests you about working for this company?', type: 'textarea', options: [] }],
        };
      }
    }
    const apply = Array.from(panel.querySelectorAll('button, input[type="submit"], [role="button"]'))
      .find(button => isVisible(button) && [button.innerText, button.textContent, button.value, button.getAttribute('aria-label'), button.getAttribute('title')]
        .filter(Boolean).some(label => /^(?:apply|send application|submit application)$/i.test(label.trim())) &&
        !button.disabled && button.getAttribute('aria-disabled') !== 'true');
    if (apply) {
      safeClick(apply);
      return { submitClicked: true, submitLabel: String(apply.innerText || apply.textContent || apply.value || apply.getAttribute('aria-label') || '').trim(), selector: 'wellfound-application-submit' };
    }
    return { stuck: true, reason: 'No enabled Apply or Send application button found inside the Wellfound application panel' };
  }

  // Internshala's final application control has a stable id and the visible
  // label is only "Submit". Prefer it over generic controls.
  if ((platform || detectPlatform()) === 'internshala') {
    const unansweredRequired = detectUnansweredRequiredQuestions();
    if (unansweredRequired.length) {
      return {stuck: true, reason: 'Internshala has required answers missing.', unansweredRequired};
    }
    const submit = document.querySelector('#submit');
    const label = String(submit?.innerText || submit?.value || '').trim();
    if (!submit || !isVisible(submit) || submit.disabled ||
        submit.getAttribute('aria-disabled') === 'true' || !/^submit$/i.test(label)) {
      return {stuck: true, reason: 'The Internshala Submit button is unavailable. The form is left open.'};
    }
    submit.scrollIntoView({block: 'center', behavior: 'instant'});
    const bounds = submit.getBoundingClientRect();
    const hit = document.elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2);
    if (!hit || !submit.contains(hit)) {
      return {stuck: true, reason: 'A dialog is covering Internshala’s Submit button. Close the dialog without exiting the application.'};
    }
    const form = submit.form || submit.closest('form');
    if (form && !form.checkValidity()) {
      return {stuck: true, reason: 'Internshala rejected a field. Check the open form for validation errors.'};
    }
    submit.click();
    return {submitClicked: true, selector: '#submit'};
  }

  const buttons = Array.from(document.querySelectorAll('button:not([disabled]), input[type="submit"]:not([disabled]), a[role="button"]:not([aria-disabled="true"]), [role="button"]:not([aria-disabled="true"])'))
    .filter(btn => isVisible(btn));
  // Use only user-facing labels here. Indeed adds data-testid/other metadata to
  // buttons; concatenating those attributes made an otherwise exact Submit label fail.
  const label = btn => [btn.innerText, btn.textContent, btn.value, btn.getAttribute('aria-label')]
    .filter(Boolean).join(' ').trim().toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
  const isSubmitLabel = text => text === 'submit' || /\bsubmit\b(?:\s+your)?\s+application\b/.test(text) ||
    /\b(?:send|confirm)\s+(?:your\s+)?application\b/.test(text) ||
    /\breview\s+and\s+submit\b/.test(text);
  const submit = buttons.find(btn => isSubmitLabel(label(btn)));
  if (submit) {
    safeClick(submit);
    return { submitClicked: true };
  }

  const nextLabels = new Set(['continue', 'next', 'next step', 'review', 'review application', 'review your application', 'proceed', 'save and continue']);
  const next = buttons.find(btn => nextLabels.has(label(btn)));
  if (next) {
    safeClick(next);
    return { advanced: true };
  }

  return { stuck: true };
}

function checkApplicationStatus(platform, currentJob = null) {
  const detectedPlatform = detectPlatform();
  const currentPlatform = detectedPlatform === 'wellfound' || detectedPlatform === 'internshala'
    ? detectedPlatform
    : platform || detectedPlatform;
  const isIndeedApplyRoute = /(^|\.)smartapply\.indeed\.com$/i.test(location.hostname) && /\/indeedapply\//i.test(location.pathname);
  const bodyText = document.body?.innerText || '';
  if (currentPlatform === 'instahyre') {
    if (currentJob?.inline) {
      const preview = getInstahyreInlinePreview();
      if (preview?.job.id === currentJob.id && preview.alreadyApplied) {
        return { submitted: true, evidence: 'Instahyre shows this posting as Applied' };
      }
      if (hasInstahyreAppliedCard(currentJob)) return { submitted: true, evidence: 'The matching Instahyre result is marked Applied' };
      return { submitted: false };
    }
    const posting = getInstahyrePosting();
    if (!posting || posting.id !== String(currentJob?.id || '')) return { submitted: false };
    const receipt = $$('h1, h2, h3, [role="status"], [role="alert"]').find(el => isVisible(el) &&
      /^(?:application submitted(?: successfully)?|your application has been submitted|you have successfully applied)[.!]?$/i.test(el.textContent.trim()));
    return receipt ? { submitted: true, evidence: receipt.textContent.trim() } : { submitted: false };
  }
  if (['lever', 'ashby'].includes(currentPlatform)) {
    const posting = getHostedPosting(currentPlatform);
    if (!posting || posting.id !== String(currentJob?.id || '')) return { submitted: false };
    const receipt = $$('h1, h2, h3, h4, [role="status"]').find(el => isVisible(el) &&
      /^(?:application submitted|thank(?:s| you) for applying|your application has been (?:submitted|received))[.!]?$/i.test(el.textContent.trim()));
    return receipt ? { submitted: true, evidence: receipt.textContent.trim() } : { submitted: false };
  }
  if (isIndeedApplyRoute && /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(bodyText)) {
    return { submitted: false, alreadyApplied: true, evidence: 'You have already applied to this job' };
  }
  if (currentPlatform === 'internshala') {
    const proReason = getInternshalaProOnlyReason();
    if (proReason) {
      return { submitted: false, alreadyApplied: false, ineligible: true, evidence: proReason };
    }
    const internshalaApplied = Array.from(document.querySelectorAll('#top_easy_apply_button, #easy_apply_button, button, a[role="button"]'))
      .some(el => isVisible(el) && /\balready\s+applied\b/i.test([el.innerText, el.textContent, el.getAttribute('aria-label')].filter(Boolean).join(' ')));
    if (internshalaApplied) {
      return { submitted: false, alreadyApplied: true, evidence: 'Internshala shows Already applied' };
    }
    const recommendationDialog = findOne(['#easy_apply_modal', '[role="dialog"]']);
    const recommendationText = recommendationDialog?.innerText || '';
    if (/recommended\s+internships\s+for\s+you/i.test(recommendationText) &&
        /\b(skip|apply now)\b/i.test(recommendationText)) {
      return { submitted: true, evidence: 'Internshala showed recommended internships after submission' };
    }
    const receipt = $$('h1, h2, h3, [role="status"], [role="alert"]').find(el => isVisible(el) &&
      /^(?:application submitted successfully|you have successfully applied|your application has been submitted)[.!]?$/i.test(el.textContent.trim()));
    return receipt ? {submitted: true, evidence: receipt.textContent.trim()} : {submitted: false};
  }
  if (currentPlatform === 'wellfound') {
    // Wellfound confirms applications with a post-submit panel headed
    // "Application scheduled for {company}" (the optional video prompts that
    // follow are not another application form). Treat that as a successful
    // submission so the queue records this job and advances.
    const submissionEvidence = getWellfoundSubmissionEvidence();
    if (submissionEvidence) {
      return { submitted: true, evidence: submissionEvidence };
    }
    const ineligibilityReason = getWellfoundIneligibilityReason();
    if (ineligibilityReason) {
      return { submitted: false, alreadyApplied: false, ineligible: true, evidence: ineligibilityReason };
    }

    const appliedControl = Array.from(document.querySelectorAll('button, [role="button"]'))
      .find(el => isVisible(el) && [el.innerText, el.textContent, el.getAttribute('aria-label'), el.getAttribute('title')]
        .filter(Boolean).some(label => /^(?:applied|already applied|application submitted)$/i.test(label.trim())));
    const priorApplicationText = /\byou\s+have\s+already\s+applied\s+(?:to|for)\s+this\s+(?:job|role)\b|\balready\s+applied\s+(?:to|for)\s+this\s+(?:job|role)\b|\bapplication\s+already\s+submitted\b/i.test(bodyText);
    if (appliedControl || priorApplicationText) {
      return { submitted: false, alreadyApplied: true, evidence: 'Wellfound indicates this job was already applied to' };
    }
  }
  if (currentPlatform === 'greenhouse') {
    const selection = window.__jobAgentGreenhouseSelection || {};
    const isMyGreenhouse = /^my\.greenhouse\.io$/i.test(location.hostname);
    if (isMyGreenhouse) {
      const routeId = getGreenhouseJobId();
      const queuedUrlId = currentJob?.url ? getGreenhouseJobId(currentJob.url) : '';
      const expectedId = queuedUrlId || String(currentJob?.id || selection.id || '');
      if (routeId && expectedId && routeId !== expectedId) return { submitted: false };
      if (routeId && routeId === expectedId && findMyGreenhouseReceipt()) {
        return { submitted: true, evidence: 'MyGreenhouse confirmed receipt on the matching job page' };
      }
    }
    const expectedTitle = String(currentJob?.title || selection.title || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const expectedCompany = String(currentJob?.company || selection.company || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    if (expectedTitle) {
      const matchingCard = getGreenhouseAppliedCards().find(card => {
        const cardText = String(card.innerText || card.textContent || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const titleNode = card.querySelector('h1, h2, h3, [role="heading"]');
        const cardTitle = String(titleNode?.innerText || titleNode?.textContent || getGreenhouseCardTitle(card, card) || '')
          .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        const titleMatches = cardTitle.includes(expectedTitle) || expectedTitle.includes(cardTitle) ||
          (expectedTitle.length >= 24 && cardTitle.slice(0, 24) === expectedTitle.slice(0, 24));
        return titleMatches && (!expectedCompany || cardText.includes(expectedCompany));
      });
      if (matchingCard) {
        return { submitted: true, evidence: 'MyGreenhouse displayed the matching job as Applied with a View application action' };
      }
    }
  }
  const confirmationSelectors = [
    '[role="alert"]', '[role="status"]', '[aria-live="polite"]', '[aria-live="assertive"]',
    'h1', 'h2', 'h3', '[data-testid*="application-success" i]', '#ia-application-success'
  ];
  const visibleText = Array.from(document.querySelectorAll(confirmationSelectors.join(',')))
    .filter(el => isVisible(el))
    .map(el => (el.innerText || el.textContent || '').trim().replace(/\s+/g, ' '))
    .filter(Boolean);
  const confirmationPattern = /(?:your\s+)?application\s+(?:(?:has\s+been|was)\s+)?(?:successfully\s+)?(?:submitted|sent|received)\b|thanks\s+for\s+applying\b|you\s+have\s+successfully\s+applied\b/i;
  const evidence = visibleText.find(text => confirmationPattern.test(text));
  const alreadyAppliedEvidence = visibleText.find(text => /\byou\s+have\s+already\s+applied\s+to\s+this\s+job\b/i.test(text));
  return {
    submitted: !!evidence,
    alreadyApplied: !!alreadyAppliedEvidence,
    evidence: evidence || alreadyAppliedEvidence || null,
  };
}

// ─── COMMAND: dismiss_modal ───────────────────────────────────────────────────

function dismissModal(platform) {
  // Internshala opens an Exit application dialog when its form is dismissed.
  if (/(^|\.)internshala\.com$/i.test(location.hostname) || platform === 'internshala') {
    return {closed: false, reason: 'Internshala drafts are left open.'};
  }
  if ((platform || detectPlatform()) === 'greenhouse') {
    const appliedCard = findMyGreenhouseReceipt() || getGreenhouseAppliedCards()[0];
    if (appliedCard) {
      let root = appliedCard;
      for (let depth = 0; root && depth < 10; depth++, root = root.parentElement) {
        const buttons = Array.from(root.querySelectorAll('button, [role="button"]')).filter(isVisible);
        const close = buttons.find(button => /close|dismiss/i.test([
          button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('data-testid'),
          typeof button.className === 'string' ? button.className : '',
        ].filter(Boolean).join(' ')) || /^(?:×|✕|x)$/i.test(String(button.innerText || button.textContent || '').trim()));
        if (close) { safeClick(close); return { closed: true }; }
        const bounds = root.getBoundingClientRect();
        const topRight = buttons.find(button => {
          const rect = button.getBoundingClientRect();
          const label = String(button.innerText || button.textContent || '').trim();
          return rect.right >= bounds.right - 90 && rect.top <= bounds.top + 90 && label.length < 4;
        });
        if (topRight) { safeClick(topRight); return { closed: true }; }
      }
    }
  }
  const closeSelectors = [
    'button[aria-label*="Dismiss" i]',
    '.artdeco-modal__dismiss',
    'button[data-testid*="close" i]',
    '.ia-CloseButton',
    'button[aria-label*="close" i]',
    '.modal-close',
    'button[class*="close" i]',
  ];

  for (const s of closeSelectors) {
    try {
      const els = document.querySelectorAll(s);
      for (const btn of els) {
        if (isVisible(btn)) {
          btn.click();
          setTimeout(() => {
            const discard = findOne([
              'button[data-control-name*="discard" i]',
              'button[aria-label*="Discard" i]',
              'button[class*="discard" i]',
            ]);
            if (discard) discard.click();
          }, 400);
          return { closed: true };
        }
      }
    } catch {}
  }
  return { closed: false };
}

// ─── Message router ───────────────────────────────────────────────────────────

const extensionRuntime = getExtensionRuntime();
if (extensionRuntime?.onMessage?.addListener) extensionRuntime.onMessage.addListener((req, sender, sendResponse) => {
  // Check if message is a state update broadcast
  if (req.type === 'AP_STATE') {
    updateDockFromState(req.state);
    return false;
  }

  const handle = () => {
    switch (req.action) {
      case 'scan_jobs':            return scanJobs(req.platform, req.expectedUrl, req.restore);
      case 'open_instahyre_preview': return openInstahyrePreview(req.currentJob, req.excludedTitles, req.expectedUrl);
      case 'instahyre_search_pagination': return instahyreSearchPagination(req.expectedUrl, req.advance, req.recoveryFromPage);
      case 'close_instahyre_preview': return closeInstahyrePreview(req.jobId, req.fallback);
      case 'check_instahyre_applied_jobs': return inspectInstahyreAppliedJobs(req.currentJob);
      case 'apply_instahyre_preview': return applyToInstahyrePreview(req.jobId);
      case 'click_job_card':       return clickJobCard(req.index, req.jobId, req.platform);
      case 'get_job_detail':       return getJobDetail(req.platform);
      case 'click_apply_btn':      return clickApplyBtn(req.platform);
      case 'check_modal_open':     return checkModalOpen(req.platform);
      case 'get_wellfound_application_state': return getWellfoundApplicationState();
      case 'get_application_context': return getApplicationContext();
      case 'detect_unanswered_required': return collectApplicationQuestions(req).then(questions => ({ questions, url: location.href }));
      case 'jarvis_preview': {
        const platform = req.platform || detectPlatform();
        if (checkModalOpen(platform).open) return {opened: true};
        if (req.checkOnly) return {opened: false};
        const control = platform === 'internshala' &&
          /(^|\.)internshala\.com$/.test(location.hostname) &&
          findOne(['#top_easy_apply_button', '#easy_apply_button']);
        if (!control || !isVisible(control) || control.disabled || control.closest('form') ||
            /submit/i.test(control.getAttribute('type') || '') ||
            !/^(?:apply now|apply)$/i.test((control.innerText || '').trim())) return {opened: false};
        safeClick(control);
        return {opened: false, clicked: true};
      }
      case 'jarvis_fill': {
        const platform = req.platform || detectPlatform();
        if (!checkModalOpen(platform).open) return {filled: false};
        const root = platform === 'greenhouse' ? findGreenhouseApplicationRoot()
          : ['lever', 'ashby', 'instahyre'].includes(platform) ? findHostedApplicationForm(platform)
          : platform === 'internshala' ? findOne(['#application-form', '#application_form', '#easy_apply_modal', '.apply-form', '#cover_letter_text'])?.closest('form, .modal, .apply-form')
          : platform === 'linkedin' ? findOne(['.jobs-easy-apply-modal', '.jobs-apply-form'])
          : platform === 'wellfound' ? findWellfoundApplicationPanel() : null;
        if (!root) return {filled: false};
        const label = normalizeLearnedQuestion(req.label);
        if (!label || /privacy|consent|certify|acknowledge|agree/.test(label)) return {filled: false};
        const fields = $$('textarea, select, input:not([type]), input[type="text"], input[type="url"], input[type="number"]', root)
          .filter(field => isVisible(field) && !field.disabled && !field.readOnly &&
            normalizeLearnedQuestion(getApplicationFieldLabel(field)) === label);
        if (fields.length !== 1) return {filled: false};
        const field = fields[0];
        field.scrollIntoView({block: 'center'});
        if (field.matches('select')) return setApplicationChoiceControl(field, req.answer).then(filled => ({filled}));
        if (field.value !== req.answer) {
          setVal(field, req.answer);
          field.blur();
        }
        return new Promise(resolve => setTimeout(() => {
          resolve({filled: field.isConnected && field.value === req.answer});
        }, 150));
      }
      case 'fill_form':            return fillForm(req.profile, req.savedAnswers, req.platform, req.learnedAnswers, req.jobContext);
      case 'workable_review_status': return getWorkableReviewStatus(req.jobId, req.title, req.nativeUrl);
      case 'click_next_or_submit': return clickNextOrSubmit(req.platform);
      case 'check_application_status': return checkApplicationStatus(req.platform, req.currentJob);
      case 'scroll_down':          return { ok: true, scrolled: scrollModalDown() };
      case 'detect_captcha':       return { captcha: detectCaptcha() };
      case 'show_captcha_alert':   return showCaptchaAlert(req.jobTitle);
      case 'dismiss_modal':        return dismissModal(req.platform);
      default:                     return { error: 'Unknown action' };
    }
  };

  Promise.resolve().then(handle).then(
    result => { try { sendResponse(result); } catch {} },
    error => { try { sendResponse({ error: String(error) }); } catch {} },
  );
  return true;
});

// ─── Persistent In-Page Dock & Live HUD ───────────────────────────────────────

function showCaptchaAlert(jobTitle) {
  scrollModalDown();
  detectCaptcha(); // will scroll visible captcha into view
  watchForCaptchaCompletion();
  const dock = document.getElementById('ja-dock');
  if (dock) {
    dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
    dock.style.boxShadow = '0 0 25px rgba(245, 158, 11, 0.6)';
    const status = document.getElementById('ja-dock-status');
    if (status) {
      status.textContent = 'Solve CAPTCHA; submission will continue automatically';
      status.style.color = '#f59e0b';
    }
    const resumeBtn = document.getElementById('ja-dock-resume');
    if (resumeBtn) resumeBtn.style.display = '';
    const apBtn = document.getElementById('ja-dock-ap');
    if (apBtn) apBtn.style.display = 'none';
    const stopBtn = document.getElementById('ja-dock-stop');
    if (stopBtn) stopBtn.style.display = 'none';
  }
  return { ok: true };
}

let captchaCompletionObserver = null;
function watchForCaptchaCompletion() {
  if (captchaCompletionObserver) captchaCompletionObserver.disconnect();
  if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
  const enabledSubmitExists = () => {
    const button = Array.from(document.querySelectorAll('button, input[type="submit"], [role="button"]'))
      .find(el => /submit\s+your\s+application/i.test([el.innerText, el.textContent, el.value, el.getAttribute('aria-label')].filter(Boolean).join(' ')));
    return !!button && isVisible(button) && !button.disabled && button.getAttribute('aria-disabled') !== 'true' && button.getAttribute('data-disabled') !== 'true';
  };
  const check = () => {
    if (!enabledSubmitExists()) return;
    captchaCompletionObserver?.disconnect();
    captchaCompletionObserver = null;
    if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
    window.__jaCaptchaPoll = null;
    sendExtensionMessage({ type: 'CAPTCHA_SOLVED' });
  };
  captchaCompletionObserver = new MutationObserver(check);
  captchaCompletionObserver.observe(document.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled', 'aria-disabled', 'data-disabled'] });
  window.__jaCaptchaPoll = setInterval(check, 500);
  check();
  setTimeout(() => {
    captchaCompletionObserver?.disconnect();
    captchaCompletionObserver = null;
    if (window.__jaCaptchaPoll) clearInterval(window.__jaCaptchaPoll);
    window.__jaCaptchaPoll = null;
  }, 10 * 60 * 1000);
}

function mountDock() {
  if (document.getElementById('ja-dock')) return;

  const dock = document.createElement('div');
  dock.id = 'ja-dock';
  dock.style.cssText = `
    position: fixed;
    bottom: 24px;
    right: 24px;
    z-index: 2147483647;
    display: flex;
    align-items: center;
    gap: 8px;
    background: rgba(9, 13, 22, 0.96);
    border: 1px solid rgba(56, 189, 248, 0.5);
    border-radius: 999px;
    padding: 7px 16px 7px 14px;
    box-shadow: 0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(56,189,248,0.2);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 12px;
    backdrop-filter: blur(16px);
    user-select: none;
    transition: all 0.25s ease;
  `;

  dock.innerHTML = `
    <span style="font-weight:800; color:#38bdf8; display:flex; align-items:center; gap:5px; white-space:nowrap;">
      ⚡ Job Agent
    </span>
    <span id="ja-dock-pulse" style="display:none; width:8px; height:8px; border-radius:50%; background:#10b981; box-shadow:0 0 8px #10b981; animation: ja-pulse 1.5s infinite;"></span>
    <span id="ja-dock-status" style="font-size:11px; color:#94a3b8; white-space:nowrap; max-width:180px; overflow:hidden; text-overflow:ellipsis;">Ready</span>
    <span id="ja-dock-stats" style="font-size:10px; font-weight:700; color:#10b981; white-space:nowrap; display:none;"></span>
    <button id="ja-dock-ap" style="
      background: linear-gradient(135deg, #10b981, #059669);
      color: #fff; border: none; border-radius: 999px;
      padding: 5px 13px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap; box-shadow: 0 2px 8px rgba(16,185,129,0.4);
    ">🚀 Auto-Pilot</button>
    <button id="ja-dock-resume" style="
      display:none; background: linear-gradient(135deg, #f59e0b, #d97706);
      color: #fff; border: none; border-radius: 999px;
      padding: 5px 13px; font-size: 11px; font-weight: 700;
      cursor: pointer; white-space: nowrap; box-shadow: 0 2px 8px rgba(245,158,11,0.4);
    ">👉 Submit & Resume</button>
    <button id="ja-dock-stop" style="
      display:none; background: #ef4444; color: #fff;
      border: none; border-radius: 999px; padding: 5px 13px;
      font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap;
    ">🛑 Stop</button>
    <button id="ja-dock-db" style="
      background: rgba(255,255,255,0.08); color: #cbd5e1;
      border: 1px solid rgba(255,255,255,0.15); border-radius: 999px;
      padding: 5px 11px; font-size: 11px; font-weight: 600; cursor: pointer;
    " title="Open Auto-Pilot Dashboard">📊</button>
    <button id="ja-dock-x" style="
      background:none; border:none; color:#475569; cursor:pointer; font-size:14px; padding:0 2px;
    " title="Hide dock">✕</button>
  `;

  document.body.appendChild(dock);

  // Setup buttons
  document.getElementById('ja-dock-ap')?.addEventListener('click', async () => {
    const btn = document.getElementById('ja-dock-ap');
    const stopBtn = document.getElementById('ja-dock-stop');
    const status = document.getElementById('ja-dock-status');

    if (btn) {
      btn.disabled = true;
      btn.textContent = '⏳ Starting...';
    }
    const platform = detectPlatform();

    try {
      const res = await sendExtensionMessage({
        type: 'START_AUTOPILOT',
        platform,
      });

      if (!res) {
        showContextRefreshNotice();
        return;
      }
      if (res?.error) {
        alert('Job Agent: ' + res.error);
        if (btn) {
          btn.disabled = false;
          btn.textContent = '🚀 Auto-Pilot';
        }
      } else {
        // Successfully started: switch to running UI immediately
        if (btn) btn.style.display = 'none';
        if (stopBtn) stopBtn.style.display = '';
        if (status) {
          status.textContent = platform === 'workable' ? 'Loading imported Workable jobs…' : 'Scanning jobs...';
          status.style.color = '#38bdf8';
        }
      }
    } catch (e) {
      alert('Job Agent: ' + String(e.message || e));
      if (btn) {
        btn.disabled = false;
        btn.textContent = '🚀 Auto-Pilot';
      }
    }
  });

  document.getElementById('ja-dock-resume')?.addEventListener('click', () => {
    const resumeBtn = document.getElementById('ja-dock-resume');
    if (resumeBtn) resumeBtn.textContent = '⏳ Submitting...';
    sendExtensionMessage({ type: 'RESUME_AUTOPILOT' });
  });

  document.getElementById('ja-dock-stop')?.addEventListener('click', () => {
    sendExtensionMessage({ type: 'STOP_AUTOPILOT' });
  });

  document.getElementById('ja-dock-db')?.addEventListener('click', () => {
    sendExtensionMessage({ type: 'OPEN_DASHBOARD' });
  });

  document.getElementById('ja-dock-x')?.addEventListener('click', () => {
    dock.style.opacity = '0';
    dock.style.transform = 'translateY(10px)';
    setTimeout(() => dock.remove(), 250);
  });

  // Initial sync
  sendExtensionMessage({ type: 'GET_STATE' }).then(res => {
    if (res?.state) updateDockFromState(res.state);
  }).catch(() => {});
}

function updateDockFromState(st) {
  if (!st) return;
  const apBtn     = document.getElementById('ja-dock-ap');
  const resumeBtn = document.getElementById('ja-dock-resume');
  const stopBtn   = document.getElementById('ja-dock-stop');
  const status    = document.getElementById('ja-dock-status');
  const pulse     = document.getElementById('ja-dock-pulse');
  const stats     = document.getElementById('ja-dock-stats');
  const dbBtn     = document.getElementById('ja-dock-db');
  const dock      = document.getElementById('ja-dock');

  if (!apBtn || !stopBtn || !status) return;

  const running = !!st.running;
  const isCaptcha = st.phase === 'paused_captcha';
  const isManualReview = st.phase === 'paused_manual';

  let otherSite = false;
  if (isCaptcha || isManualReview) {
    try {
      const host = url => new URL(url).hostname.replace(/^www\./, '');
      otherSite = host(st.currentJob.url) !== host(location.href);
    } catch { otherSite = true; }
  }

  if (isCaptcha && !otherSite) {
    apBtn.style.display = 'none';
    stopBtn.style.display = 'none';
    if (resumeBtn) {
      resumeBtn.style.display = '';
      resumeBtn.textContent = '👉 Submit & Resume';
    }
    if (pulse) pulse.style.display = 'none';
    status.textContent = 'Solve CAPTCHA; submission continues automatically';
    status.style.color = '#f59e0b';
    if (dock) {
      dock.style.borderColor = 'rgba(245, 158, 11, 0.9)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(245,158,11,0.4)';
    }
  } else if (isManualReview && !otherSite) {
    apBtn.style.display = 'none';
    stopBtn.style.display = 'none';
    if (resumeBtn) {
      resumeBtn.style.display = '';
      resumeBtn.textContent = '↻ Retry Current Application';
    }
    if (pulse) pulse.style.display = 'none';
    status.textContent = (st.statusMsg || 'Manual review required').slice(0, 60);
    status.style.color = '#f59e0b';
    if (dock) {
      dock.style.borderColor = 'rgba(245,158,11,0.9)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(245,158,11,0.4)';
    }
  } else {
    if (resumeBtn) resumeBtn.style.display = 'none';
    apBtn.style.display   = running ? 'none' : '';
    stopBtn.style.display = running ? '' : 'none';
    if (pulse) pulse.style.display = running ? 'inline-block' : 'none';
    status.textContent = (otherSite ? 'Another site has a paused job' : st.statusMsg || 'Ready').slice(0, 35);
    status.style.color = running ? '#38bdf8' : '#94a3b8';
    if (dock) {
      dock.style.borderColor = 'rgba(56, 189, 248, 0.5)';
      dock.style.boxShadow = '0 10px 30px rgba(0,0,0,0.7), 0 0 20px rgba(56,189,248,0.2)';
    }
  }

  const applied = st.appliedJobs?.length || 0;
  const pending = st.pendingJobs?.length || 0;

  if (stats) {
    if (running || applied > 0 || pending > 0) {
      stats.style.display = 'inline-block';
      stats.textContent = `✅${applied} ${pending > 0 ? `⏸️${pending}` : ''}`;
    } else {
      stats.style.display = 'none';
    }
  }

  if (dbBtn && pending > 0) {
    dbBtn.textContent = `📊 ${pending}`;
    dbBtn.style.color = '#f59e0b';
    dbBtn.style.borderColor = 'rgba(245,158,11,0.5)';
  }
}

// Mount dock after DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => setTimeout(mountDock, 1000));
} else {
  setTimeout(mountDock, 1000);
}

// Re-mount on SPA navigation (Indeed/LinkedIn route changes)
window.__JA_LAST_HREF__ = location.href;
new MutationObserver(() => {
  if (location.href !== window.__JA_LAST_HREF__) {
    window.__JA_LAST_HREF__ = location.href;
    setTimeout(mountDock, 1500);
  }
}).observe(document.body || document.documentElement, { subtree: true, childList: true });
