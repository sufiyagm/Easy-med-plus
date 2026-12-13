const STORAGE_KEY = "easyMedPlus.local.v1";
const main = document.querySelector("#main-content");
const headerLanguage = document.querySelector("#header-language");
const networkStatus = document.querySelector("#network-status");
const bottomNav = document.querySelector("#bottom-nav");
const sosFab = document.querySelector("#sos-fab");
const toast = document.querySelector("#toast");
const liveRegion = document.querySelector("#live-region");
const audioPlayerElement = document.querySelector("#audio-player");

const state = {
  page: "language",
  language: "",
  textSize: "normal",
  reminders: [],
  contact: null,
  problem: null,
  answers: [],
  selectedDistrict: "all",
  selectedFacilityType: "all",
  facilitySearch: "",
  smsMessages: [],
  smsAssessment: null,
  categoryIndex: 0
};
let content = {};
let symptomData = {};
let facilitiesData = {};
let fileWarningBanner = null;
let toastTimer;
let audioManifest = [];
let audioDownloadController = null;
const audioPlayer = createAudioPlayer();

if (location.protocol === "file:") {
  fileWarningBanner = document.createElement("div");
  fileWarningBanner.className = "alert file-warning";
  fileWarningBanner.setAttribute("role", "alert");
  fileWarningBanner.textContent = "Please open this app using a local server (see README), otherwise offline mode and audio will not work. / ದಯವಿಟ್ಟು ಈ ಆ್ಯಪ್ ಅನ್ನು ಸ್ಥಳೀಯ ಸರ್ವರ್ ಮೂಲಕ ತೆರೆಯಿರಿ (README ನೋಡಿ); ಇಲ್ಲವಾದರೆ ಆಫ್‌ಲೈನ್ ಮತ್ತು ಧ್ವನಿ ಕೆಲಸ ಮಾಡುವುದಿಲ್ಲ.";
  document.querySelector(".topbar").after(fileWarningBanner);
}

function readSavedState() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    if (saved && typeof saved === "object") {
      state.language = saved.language === "kn" || saved.language === "en" ? saved.language : "";
      state.textSize = ["normal", "large", "extraLarge"].includes(saved.textSize) ? saved.textSize : "normal";
      state.reminders = Array.isArray(saved.reminders) ? saved.reminders : [];
      state.contact = saved.contact && typeof saved.contact === "object" ? saved.contact : null;
    }
  } catch (error) {
    console.error("Could not read Easy Med+ local data:", error);
    state.page = "language";
  }
}

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      language: state.language,
      textSize: state.textSize,
      reminders: state.reminders,
      contact: state.contact
    }));
  } catch (error) {
    console.error("Could not save Easy Med+ data on this phone:", error);
    showToast(t("saveError"));
  }
}

function answerSeverity(question, answer) {
  if (!question) return null;
  return answer === "yes" ? question.severity : question.no_severity || null;
}

function t(key) {
  const value = key.split(".").reduce((object, part) => object && object[part], content);
  return typeof value === "string" ? value : key;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, character => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[character]));
}

function callLink(phone, label) {
  if (!isValidPhone(phone)) return `<p class="meta">${escapeHtml(t("phoneUnavailable"))}</p>`;
  return `<a class="button full" href="tel:${encodeURIComponent(phone)}" aria-label="${escapeHtml(label)}">${escapeHtml(label)}</a>`;
}

function isValidPhone(phone) {
  let digits = String(phone || "").replace(/\D/g, "");
  if (digits.startsWith("91") && digits.length === 12) digits = digits.slice(2);
  return /^\d{3,4}$/.test(digits) || /^[6-9]\d{9}$/.test(digits) || /^0[1-9]\d{8,10}$/.test(digits);
}

function render() {
  document.documentElement.lang = state.language || "en";
  headerLanguage.setAttribute("aria-label", t("language"));
  document.body.classList.remove("text-large", "text-extra-large");
  if (state.textSize === "large") document.body.classList.add("text-large");
  if (state.textSize === "extraLarge") document.body.classList.add("text-extra-large");
  headerLanguage.value = state.language || "en";
  updateNetworkStatus();
  renderNav();
  sosFab.hidden = false;
  sosFab.textContent = t("sos");
  sosFab.setAttribute("aria-label", t("sos"));
  updateAudioControls();

  if (state.page === "language") {
    bottomNav.hidden = true;
    main.innerHTML = renderLanguageSelect();
  } else {
    bottomNav.hidden = false;
    switch (state.page) {
      case "home": main.innerHTML = renderHome(); break;
      case "health": main.innerHTML = renderHealth(); break;
      case "guide": main.innerHTML = renderGuide(); break;
      case "symptoms": main.innerHTML = renderSymptoms(); break;
      case "symptom-question": main.innerHTML = renderSymptomQuestion(); break;
      case "symptom-result": main.innerHTML = renderSymptomResult(); break;
      case "facilities": main.innerHTML = renderFacilities(); break;
      case "sos": main.innerHTML = renderSos(); break;
      case "reminders": main.innerHTML = renderReminders(); break;
      case "sms": main.innerHTML = renderSms(); break;
      case "settings": main.innerHTML = renderSettings(); break;
      case "about": main.innerHTML = renderAbout(); break;
      default: main.innerHTML = `<section class="card"><p>${escapeHtml(t("notFound"))}</p><button class="button" data-action="home">${escapeHtml(t("backHome"))}</button></section>`;
    }
    main.insertAdjacentHTML("afterbegin", screenHeading());
  }
  updateDueReminderNotice();
}

function screenHeading() {
  return `<div class="screen-heading">
    <div><h1>${escapeHtml(pageTitle())}</h1></div>
    <button class="listen-button" type="button" data-action="speak">${escapeHtml(t("speakScreen"))}</button>
  </div>`;
}

function pageTitle() {
  const titles = {
    home: "home", health: "healthTitle", guide: "guideTitle", symptoms: "symptomTitle",
    "symptom-question": "symptomTitle", "symptom-result": "symptomTitle",
    facilities: "facilitiesTitle", sos: "sosTitle", reminders: "remindersTitle",
    sms: "smsTitle", settings: "settingsTitle", about: "about"
  };
  return t(titles[state.page] || "appName");
}

function renderLanguageSelect() {
  return `<section class="language-screen">
    <div class="icon" aria-hidden="true">✚</div>
    <h1>${escapeHtml(t("languagePrompt"))}</h1>
    <p class="muted">${escapeHtml(t("welcome"))}</p>
    <button class="button language-choice" data-action="language" data-language="kn" aria-label="ಕನ್ನಡ">🌿　ಕನ್ನಡ</button>
    <button class="button language-choice secondary" data-action="language" data-language="en" aria-label="English">🌱　English</button>
    <button class="listen-button" data-action="speak">${escapeHtml(t("speakScreen"))}</button>
    <div class="status-row"><span class="status-badge" id="language-online">${escapeHtml(t(navigator.onLine ? "online" : "offline"))}</span></div>
  </section>`;
}

function renderHome() {
  const menu = [
    ["health", "healthInfo", "📚"], ["symptoms", "symptomCheck", "🩺"],
    ["facilities", "nearbyHelp", "📍"], ["reminders", "reminders", "📅"],
    ["settings", "settings", "⚙️"], ["sms", "smsTitle", "✉️"]
  ];
  const updated = new Date();
  const date = new Intl.DateTimeFormat(state.language === "kn" ? "kn-IN" : "en-IN", {
    day: "numeric", month: "short", year: "numeric"
  }).format(updated);
  const upcoming = getUpcomingReminders();
  return `<section class="welcome">
    <h1>${escapeHtml(t("homeGreeting"))}</h1>
    <p>${escapeHtml(t("homeTip"))}</p>
    <div class="status-row">
      <span class="status-badge ${navigator.onLine ? "" : "offline"}" id="home-network-status">${escapeHtml(t(navigator.onLine ? "online" : "offline"))}</span>
      <span class="meta">${escapeHtml(t("lastUpdated"))}: <time datetime="2026-10-30">${escapeHtml(date)}</time></span>
    </div>
  </section>
  <div class="grid home-grid" aria-label="${escapeHtml(t("menuLabel"))}">
    ${menu.map(([page, label, icon]) => `<button class="tile" data-action="navigate" data-page="${page}"><span class="icon" aria-hidden="true">${icon}</span><span>${escapeHtml(t(label))}</span></button>`).join("")}
  </div>
  <section class="card" style="margin-top:.8rem">
    <h2>${escapeHtml(t("upcomingReminders"))}</h2>
    ${upcoming.length ? `<ul>${upcoming.slice(0, 3).map(item => `<li>${escapeHtml(item.title)} — ${escapeHtml(formatDate(item.date))}</li>`).join("")}</ul>` : `<p>${escapeHtml(t("noUpcoming"))}</p>`}
    <button class="button secondary" data-action="navigate" data-page="reminders">${escapeHtml(t("open"))} ${escapeHtml(t("reminders"))}</button>
  </section>
  <p class="meta" style="margin-top:.8rem"><button class="button secondary" data-action="navigate" data-page="about">${escapeHtml(t("about"))}</button></p>`;
}

function renderHealth() {
  return `<p class="muted">${escapeHtml(t("healthIntro"))}</p>
    ${content.categories.map((category, index) => `<button class="card category-link" data-action="category" data-index="${index}" aria-label="${escapeHtml(category.title)}">
      <span class="icon" aria-hidden="true">${escapeHtml(category.icon)}</span>
      <span><strong>${escapeHtml(category.title)}</strong><br><span class="meta">${escapeHtml(category.summary)}</span></span>
    </button>`).join("")}`;
}

function renderGuide() {
  const category = content.categories[state.categoryIndex];
  if (!category) return `<p>${escapeHtml(t("notFound"))}</p>`;
  return `<p class="muted">${escapeHtml(category.title)} — ${escapeHtml(category.summary)}</p>
    ${category.guides.map(guide => `<article class="guide-card">
      <h2><span aria-hidden="true">${escapeHtml(guide.icon)}</span> ${escapeHtml(guide.title)}</h2>
      <ol>${guide.steps.map(step => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
      <button class="listen-button" data-action="play-audio" data-audio-key="guide_${category.id}_${category.guides.indexOf(guide)}" data-audio-title="${escapeHtml(guide.title)}" data-audio-text="${escapeHtml(guide.title + ". " + guide.steps.join(". "))}">${escapeHtml(t("listen"))}</button>
    </article>`).join("")}
    <button class="button secondary" data-action="navigate" data-page="health">${escapeHtml(t("back"))}</button>`;
}

function renderSymptoms() {
  return `<p class="muted">${escapeHtml(t("symptomIntro"))}</p>
    <div class="grid">${symptomData.problems.map(problem => `<button class="tile" data-action="start-symptoms" data-problem="${escapeHtml(problem.id)}">
      <span class="icon" aria-hidden="true">${escapeHtml(problem.icon)}</span><span>${escapeHtml(t(problem.label))}</span>
    </button>`).join("")}</div>`;
}

function renderSymptomQuestion() {
  const problem = getCurrentProblem();
  if (!problem) return `<p>${escapeHtml(t("pickProblem"))}</p>`;
  const index = state.answers.length;
  const item = problem.questions[index];
  if (!item) return renderSymptomResult();
  const questionText = t(`symptomQuestions.${item.id}`);
  return `<div class="question-box" aria-live="polite">
    <span class="icon" aria-hidden="true">${escapeHtml(item.icon || problem.icon)}</span>
    <p class="meta">${escapeHtml(t(problem.label))} · ${escapeHtml(t("question"))} ${index + 1} ${escapeHtml(t("of"))} ${problem.questions.length}</p>
    <h2>${escapeHtml(questionText)}</h2>
    <button class="listen-button" data-action="play-audio" data-audio-key="symptom_question_${problem.id}_${item.id}" data-audio-title="${escapeHtml(questionText)}" data-audio-text="${escapeHtml(questionText)}">${escapeHtml(t("listen"))}</button>
  </div>
  <div class="choice-row">
    <button class="choice" data-action="answer" data-answer="yes" aria-label="${escapeHtml(t("yes"))}">${escapeHtml(t("yes"))}</button>
    <button class="choice no" data-action="answer" data-answer="no" aria-label="${escapeHtml(t("no"))}">${escapeHtml(t("no"))}</button>
  </div>
  <p class="meta" style="margin-top:1rem">${escapeHtml(t("guidanceOnly"))}</p>
  <div class="button-row"><button class="button secondary" data-action="question-back">${escapeHtml(t("back"))}</button><button class="button secondary" data-action="navigate" data-page="symptoms">${escapeHtml(t("cancel"))}</button></div>`;
}

function getCurrentProblem() {
  return symptomData.problems && symptomData.problems.find(problem => problem.id === state.problem);
}

function renderSymptomResult() {
  const problem = getCurrentProblem();
  if (!problem) return `<p>${escapeHtml(t("pickProblem"))}</p>`;
  const highest = state.answers.reduce((result, answer, index) => {
    const level = answerSeverity(problem.questions[index], answer);
    return level && symptomData.levels[level] > symptomData.levels[result] ? level : result;
  }, "green");
  const outcome = {
    green: ["manageHome", "green"],
    amber: ["visitSoon", "amber"],
    red: ["urgent", "red"]
  }[highest];
  const advice = content.symptomAdvice[problem.id][highest];
  const summary = highest === "green" ? t("manageHome") : highest === "amber" ? t("visitSoon") : t("urgent");
  const text = `${summary}. ${advice.steps.join(". ")}`;
  return `<section class="outcome ${outcome[1]}">
    <h2>${highest === "red" ? "🔴" : highest === "amber" ? "🟠" : "🟢"} ${escapeHtml(t(outcome[0]))}</h2>
    <ul>${advice.steps.map(tip => `<li>${escapeHtml(tip)}</li>`).join("")}</ul>
    <button class="listen-button" data-action="play-audio" data-audio-key="symptom_result_${problem.id}_${highest}" data-audio-title="${escapeHtml(t(outcome[0]))}" data-audio-text="${escapeHtml(text)}">${escapeHtml(t("listen"))}</button>
    ${highest === "red" ? callLink("108", t("callEmergency")) : ""}
    ${highest !== "green" ? `<button class="button secondary full" data-action="navigate" data-page="facilities">${escapeHtml(t("findNearestHospital"))}</button>` : ""}
    <p class="meta">${escapeHtml(t("guidanceOnly"))}</p>
  </section>
  <div class="button-row"><button class="button" data-action="navigate" data-page="symptoms">${escapeHtml(t("symptomCheck"))}</button><button class="button secondary" data-action="home">${escapeHtml(t("backHome"))}</button></div>`;
}

function getFacilityRecords() {
    const records = [...(facilitiesData.facilities || [])];
    for (const district of facilitiesData.districts) {
      for (const template of facilitiesData.required_facility_templates) {
        const id = `${district.id}-${template.id_suffix}`;
        if (records.some(record => record.district === district.id && record.type === template.type)) continue;
        records.push({
          id,
          district: district.id,
          name_en: `${district.name_en} ${template.name_en}`,
          name_kn: `${district.name_kn} ${template.name_kn}`,
          type: template.type,
          taluk: district.name_en,
          phone: null,
          hours: template.hours,
          free: template.free,
          source: "Needs official verification",
          last_verified: null
        });
      }
    }
    return records;
}

function isVerifiedFacility(facility) {
    if (!facility.source || /needs official verification|pending official verification/i.test(facility.source)) return false;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(facility.last_verified || "")) return false;
    const date = new Date(`${facility.last_verified}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === facility.last_verified && date <= new Date();
}

function mapLink(facility) {
    if (!navigator.onLine) return "";
    const district = facilitiesData.districts.find(item => item.id === facility.district);
    const query = encodeURIComponent(`${facility.name_en} ${district?.name_en || facility.district}`);
    return `<a class="button secondary full" href="https://www.google.com/maps/search/?api=1&amp;query=${query}" target="_blank" rel="noopener">${escapeHtml(t("findMap"))}</a>`;
}

function renderFacilities() {
    const types = ["PHC", "CHC", "district_hospital", "taluk_hospital", "pharmacy", "health_office"];
    const facilities = getFacilityRecords()
      .filter(item => state.selectedDistrict === "all" || item.district === state.selectedDistrict)
      .filter(item => state.selectedFacilityType === "all" || item.type === state.selectedFacilityType)
      .filter(item => `${item.name_en} ${item.name_kn} ${item.taluk}`.toLowerCase().includes(state.facilitySearch.toLowerCase()))
      .sort((a, b) => Number(b.free === true) - Number(a.free === true));
    const hasAdditional = facilitiesData.facilities.some(item =>
      (state.selectedDistrict === "all" || item.district === state.selectedDistrict) &&
      ["PHC", "CHC", "pharmacy"].includes(item.type)
    );
    const helplines = facilitiesData.helplines.map(item => `<article class="facility-card">
      <h3>${escapeHtml(state.language === "kn" ? item.name_kn : item.name_en)}</h3>
      ${callLink(item.phone, `${t("call")} ${item.phone}`)}
    </article>`).join("");
    return `<p class="muted">${escapeHtml(t("facilitiesIntro"))}</p>
    <button class="listen-button" data-action="play-audio" data-audio-key="sms_help_intro" data-audio-title="${escapeHtml(t("nearbyHelp"))}" data-audio-text="${escapeHtml([t("smsIntro"), t("smsSimulated"), t("facilitiesIntro")].join(". "))}">${escapeHtml(t("listen"))}</button>
    <label class="form-field">${escapeHtml(t("district"))}
      <select data-action="district"><option value="all" ${state.selectedDistrict === "all" ? "selected" : ""}>${escapeHtml(t("allDistricts"))}</option>
        ${facilitiesData.districts.map(district => `<option value="${escapeHtml(district.id)}" ${state.selectedDistrict === district.id ? "selected" : ""}>${escapeHtml(state.language === "kn" ? district.name_kn : district.name_en)}</option>`).join("")}
    </select>
    </label>
    <label class="form-field">${escapeHtml(t("facilityType"))}
      <select data-action="facility-type"><option value="all">${escapeHtml(t("allTypes"))}</option>
        ${types.map(type => `<option value="${type}" ${state.selectedFacilityType === type ? "selected" : ""}>${escapeHtml(t(`type_${type}`))}</option>`).join("")}
      </select>
    </label>
    <label class="form-field">${escapeHtml(t("searchFacilities"))}<input type="search" data-action="facility-search" value="${escapeHtml(state.facilitySearch)}"></label>
    <h2>${escapeHtml(t("statewideHelplines"))}</h2>${helplines}
    ${facilities.length ? facilities.map(item => {
      const name = state.language === "kn" ? item.name_kn : item.name_en;
      return `<article class="facility-card">
        <div class="facility-top"><h2>${escapeHtml(name)}</h2>${isVerifiedFacility(item) ? "" : `<span class="tag sample">${escapeHtml(t("sampleData"))}</span>`}</div>
        <p><span class="tag">${escapeHtml(t(`type_${item.type}`))}</span> ${escapeHtml(item.taluk || "")}</p>
        <p>${escapeHtml(item.free ? t("publicService") : t("paidOrUnknown"))}</p>
        <p>${escapeHtml(t("hours"))}: ${escapeHtml(t(item.hours))}</p>
        ${isValidPhone(item.phone) ? callLink(item.phone, `${t("call")} ${item.phone}`) : `<p class="meta">${escapeHtml(t("phoneUnavailable"))}</p>`}
        ${mapLink(item)}
      </article>`;
    }).join("") : `<p class="empty-state">${escapeHtml(t("noFacilities"))}</p>`}
    ${!hasAdditional ? `<p class="alert">${escapeHtml(t("moreFacilitiesSoon"))}</p>` : ""}`;
}

function renderSos() {
    const numbers = [
      ["108", "🚑", "ambulance"], ["112", "🚨", "emergency"], ["104", "🩺", "healthHelpline"], ["1098", "🧒", "childHelpline"]
    ];
    return `<p class="muted">${escapeHtml(t("sosIntro"))}</p>
    <div class="grid">${numbers.map(([number, icon, label]) => `<a class="tile" href="tel:${number}" aria-label="${escapeHtml(t("call"))} ${number} ${escapeHtml(t(label))}">
      <span class="icon" aria-hidden="true">${icon}</span><span>${number} · ${escapeHtml(t(label))}</span>
    </a>`).join("")}</div>
  <section class="card" style="margin-top:.8rem">
    <h2>${escapeHtml(t("familyContact"))}</h2>
    ${state.contact ? `<p>${escapeHtml(state.contact.name)} · ${escapeHtml(state.contact.phone)}</p>${callLink(state.contact.phone, `${t("call")} ${state.contact.name}`)}` : `<p>${escapeHtml(t("noFamilyContact"))}</p>`}
    <form id="contact-form">
      <label class="form-field">${escapeHtml(t("familyContact"))}<input name="name" autocomplete="name" required maxlength="40" value="${escapeHtml(state.contact?.name || "")}"></label>
      <label class="form-field">${escapeHtml(t("phoneNumber"))}<input name="phone" type="tel" inputmode="tel" autocomplete="tel" required maxlength="16" pattern="[+0-9 ()-]{8,16}" value="${escapeHtml(state.contact?.phone || "")}"></label>
      <button class="button full" type="submit">${escapeHtml(t("saveContact"))}</button>
    </form>
  </section>
  <section class="card" style="margin-top:.8rem"><h2>${escapeHtml(t("whileWait"))}</h2><ol class="instructions">${content.whileWaitSteps.map(step => `<li>${escapeHtml(step)}</li>`).join("")}</ol>
  <button class="listen-button" data-action="play-audio" data-audio-key="sos_instructions" data-audio-title="${escapeHtml(t("whileWait"))}" data-audio-text="${escapeHtml(content.whileWaitSteps.join(". "))}">${escapeHtml(t("listen"))}</button></section>`;
}

function renderReminders() {
  const reminders = [...state.reminders].sort((a, b) => a.date.localeCompare(b.date));
  return `<p class="muted">${escapeHtml(t("remindersIntro"))}</p>
  <section class="card">
    <h2>${escapeHtml(t("addReminder"))}</h2>
    <form id="reminder-form">
      <label class="form-field">${escapeHtml(t("reminderTitle"))}<input name="title" maxlength="80" required></label>
      <label class="form-field">${escapeHtml(t("date"))}<input name="date" type="date" required></label>
      <button class="button full" type="submit">${escapeHtml(t("saveReminder"))}</button>
    </form>
  </section>
  <section class="card" style="margin-top:.8rem">
    <h2>${escapeHtml(t("makeVaccinePlan"))}</h2>
    <p>${escapeHtml(t("scheduleNote"))}</p>
    <form id="vaccine-form">
      <label class="form-field">${escapeHtml(t("childDob"))}<input name="dob" type="date" required></label>
      <button class="button secondary full" type="submit">${escapeHtml(t("makeVaccinePlan"))}</button>
    </form>
  </section>
  <p class="meta">${escapeHtml(t("notificationInfo"))}</p>
  <h2>${escapeHtml(t("remindersTitle"))}</h2>
  ${reminders.length ? reminders.map(item => `<article class="reminder-card">
    <div class="facility-top"><div><h3>${escapeHtml(item.title)}</h3><time datetime="${escapeHtml(item.date)}">${escapeHtml(formatDate(item.date))}</time></div>
    <button class="button secondary" data-action="delete-reminder" data-id="${escapeHtml(item.id)}" aria-label="${escapeHtml(t("delete"))} ${escapeHtml(item.title)}">${escapeHtml(t("delete"))}</button></div>
    ${item.date < todayString() ? `<span class="tag">${escapeHtml(t("overdue"))}</span>` : item.date === todayString() ? `<span class="tag free">${escapeHtml(t("dueToday"))}</span>` : ""}
  </article>`).join("") : `<p class="empty-state">${escapeHtml(t("noReminders"))}</p>`}`;
}

function renderSms() {
  const commands = [
    ["HELP", "smsHelpMeaning"], ["FEVER", "smsFeverMeaning"], ["COUGH", "smsCoughMeaning"],
    ["LOOSE", "smsLooseMeaning"], ["INJURY", "smsInjuryMeaning"], ["PREG", "smsPregMeaning"],
    ["CHILD", "smsChildMeaning"], ["PHC <district name>", "smsPhcMeaning"], ["SOS", "smsSosMeaning"]
  ];
  return `<div class="alert sms-demo" role="note">${escapeHtml(t("smsDemoBanner"))}</div>
    <section class="card">
      <p>${escapeHtml(t("smsIntro"))}</p>
      <button class="listen-button" data-action="play-audio" data-audio-key="sms_help_intro" data-audio-title="${escapeHtml(t("smsIntro"))}" data-audio-text="${escapeHtml([t("smsIntro"), t("smsSimulated"), t("facilitiesIntro")].join(". "))}">${escapeHtml(t("listen"))}</button>
    </section>
    <section class="card sms-how"><h2>${escapeHtml(t("smsHow"))}</h2><ol>
      <li><span aria-hidden="true">✍️</span> ${escapeHtml(t("smsStep1"))}</li>
      <li><span aria-hidden="true">📨</span> ${escapeHtml(t("smsStep2"))} <strong>${escapeHtml(t("smsDemoNumber"))}</strong></li>
      <li><span aria-hidden="true">💬</span> ${escapeHtml(t("smsStep3"))}</li>
    </ol></section>
    <section><h2>${escapeHtml(t("smsCommandsTitle"))}</h2>
      ${commands.map(([command, meaning]) => `<article class="sms-command card">
        <div><code>${escapeHtml(command)}</code><p>${escapeHtml(t(meaning))}</p></div>
        <button class="button secondary" data-action="sms-try" data-command="${escapeHtml(command.split(" ")[0])}">${escapeHtml(t("smsTry"))}</button>
      </article>`).join("")}
    </section>
    <section class="sms-chat card" aria-label="${escapeHtml(t("smsSimulator"))}">
      <h2>${escapeHtml(t("smsSimulator"))}</h2>
      <div id="sms-chat-messages" class="sms-chat-messages" aria-live="polite">
        ${state.smsMessages.map(message => `<p class="sms-bubble ${message.from === "user" ? "sms-user" : "sms-app"}"><strong>${message.from === "user" ? escapeHtml(t("smsYou")) : escapeHtml(t("smsReplyLabel"))}:</strong> ${escapeHtml(message.text)}</p>`).join("")}
      </div>
      <form id="sms-form" class="sms-form">
        <label class="sr-only" for="sms-input">${escapeHtml(t("smsInputLabel"))}</label>
        <input id="sms-input" name="command" autocomplete="off" maxlength="80" required>
        <button class="button" type="submit">${escapeHtml(t("smsSend"))}</button>
      </form>
      <button class="button secondary" data-action="sms-clear">${escapeHtml(t("smsClear"))}</button>
    </section>
    <p class="alert">${escapeHtml(t("smsNoInternet"))}</p>`;
}

function renderSettings() {
  return `<section class="card">
    <label class="form-field">${escapeHtml(t("language"))}
      <select data-action="settings-language"><option value="kn" ${state.language === "kn" ? "selected" : ""}>ಕನ್ನಡ</option><option value="en" ${state.language === "en" ? "selected" : ""}>English</option></select>
    </label>
    <label class="form-field">${escapeHtml(t("textSize"))}
      <select data-action="text-size">
        <option value="normal" ${state.textSize === "normal" ? "selected" : ""}>${escapeHtml(t("normal"))}</option>
        <option value="large" ${state.textSize === "large" ? "selected" : ""}>${escapeHtml(t("large"))}</option>
        <option value="extraLarge" ${state.textSize === "extraLarge" ? "selected" : ""}>${escapeHtml(t("extraLarge"))}</option>
      </select>
    </label>
    <section class="audio-download">
      <h2>${escapeHtml(t("offlineAudioTitle"))}</h2>
      <p>${escapeHtml(t("offlineAudioInfo"))}</p>
      <button class="button full" data-action="download-audio">${escapeHtml(t("downloadAudio"))}</button>
      <button class="button secondary full" data-action="cancel-audio-download" hidden>${escapeHtml(t("cancelAudioDownload"))}</button>
      <p id="audio-download-progress" class="meta" role="status" hidden></p>
    </section>
    <button class="button danger full" data-action="clear-data">${escapeHtml(t("clearData"))}</button>
  </section>
  <section class="card" style="margin-top:.8rem"><h2>${escapeHtml(t("privacyTitle"))}</h2><p>${escapeHtml(t("privacyBody"))}</p></section>
  <button class="button secondary" style="margin-top:.8rem" data-action="navigate" data-page="about">${escapeHtml(t("about"))}</button>`;
}

function renderAbout() {
  return `<section class="card">
    <h2>${escapeHtml(t("appName"))}</h2>
    <p>${escapeHtml(t("aboutTeam"))}</p>
    <p><strong>${escapeHtml(t("privacyTitle"))}:</strong> ${escapeHtml(t("privacyBody"))}</p>
    <div class="alert">${escapeHtml(t("aboutDisclaimer"))}</div>
    <p class="meta" style="margin-top:.8rem">${escapeHtml(t("smsSimulated"))}</p>
    <p class="meta">${escapeHtml(t("facilitiesIntro"))}</p>
  </section>`;
}

function renderNav() {
  const items = [
    ["home", "navHome", "⌂"], ["health", "navHealth", "📚"], ["symptoms", "navSymptoms", "🩺"],
    ["facilities", "navFacilities", "📍"], ["reminders", "navReminders", "📅"], ["settings", "navSettings", "⚙️"]
  ];
  bottomNav.setAttribute("aria-label", t("menuLabel"));
  bottomNav.innerHTML = items.map(([page, label, icon]) => `<button type="button" data-action="navigate" data-page="${page}" aria-current="${state.page === page ? "page" : "false"}">
    <span aria-hidden="true">${icon}</span><span>${escapeHtml(t(label))}</span>
  </button>`).join("");
}

function todayString() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function formatDate(value) {
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat(state.language === "kn" ? "kn-IN" : "en-IN", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function getUpcomingReminders() {
  const today = todayString();
  const soon = new Date();
  soon.setDate(soon.getDate() + 14);
  const end = `${soon.getFullYear()}-${String(soon.getMonth() + 1).padStart(2, "0")}-${String(soon.getDate()).padStart(2, "0")}`;
  return [...state.reminders].filter(item => item.date >= today && item.date <= end).sort((a, b) => a.date.localeCompare(b.date));
}

function updateNetworkStatus() {
  const isOffline = !navigator.onLine;
  const label = t(isOffline ? "offline" : "online");
  [networkStatus, document.querySelector("#home-network-status"), document.querySelector("#language-online")]
    .filter(Boolean)
    .forEach(status => {
      status.textContent = label;
      status.classList.toggle("offline", isOffline);
    });
}

function showToast(message) {
  toast.textContent = message;
  toast.hidden = false;
  liveRegion.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.hidden = true; }, 4000);
}

function updateDueReminderNotice() {
  if (state.page !== "home") return;
  const due = state.reminders.filter(item => item.date === todayString());
  if (due.length) showToast(`${t("reminderDue")} ${due.map(item => item.title).join(", ")}`);
}

function setLanguage(language) {
  cancelAudioDownload();
  audioPlayer.stop();
  state.language = language;
  content = window.easyMedContent[language];
  state.page = "home";
  persist();
  render();
}

function openPage(page) {
  cancelAudioDownload();
  audioPlayer.stop();
  state.page = page;
  render();
  window.scrollTo(0, 0);
}

function speak(text) {
  audioPlayer.play("screen_reading", t("screenReading"), text);
}

function createAudioPlayer() {
  const player = {
    audio: null,
    title: "",
    active: false,
    parts: [],
    partIndex: 0,
    sentences: [],
    sentenceIndex: 0,
    paused: false,
    rate: 1,
    token: 0,
    async play(key, title, text) {
      this.stop();
      const requestToken = ++this.token;
      this.title = title;
      this.text = text;
      this.paused = false;
      const entries = audioManifest
        .filter(item => item.lang === state.language && item.key === key)
        .sort((a, b) => (a.part || 1) - (b.part || 1));
      if (entries.length) {
        this.parts = entries;
        this.partIndex = 0;
        this.active = true;
        updateAudioControls();
        this.playPart(requestToken);
      } else {
        this.playSpeech(title, text);
      }
    },
    async playSpeech(title, text) {
      this.stop();
      this.title = title;
      this.sentences = splitSentences(text);
      this.sentenceIndex = 0;
      const requestToken = ++this.token;
      if (!this.sentences.length || !("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
        showToast(t("audioUnavailable"));
        return;
      }
      this.active = true;
      updateAudioControls();
      const voices = await waitForVoices();
      if (this.token !== requestToken) return;
      const prefix = state.language === "kn" ? "kn" : "en";
      const voice = voices.find(item => item.lang.toLowerCase().startsWith(prefix));
      if (!voice) {
        showToast(t("audioUnavailable"));
        this.stop();
        return;
      }
      this.voice = voice;
      this.paused = false;
      updateAudioControls();
      this.speakSentence();
    },
    playPart(requestToken) {
      if (requestToken !== this.token || this.partIndex >= this.parts.length) {
        if (requestToken === this.token) this.finish();
        return;
      }
      const entry = this.parts[this.partIndex];
      const path = `./${entry.path.replace(/^\.\//, "")}`;
      const audio = new Audio(path);
      this.audio = audio;
      audio.preload = "auto";
      audio.playbackRate = this.rate;
      audio.addEventListener("timeupdate", updateAudioControls);
      audio.addEventListener("loadedmetadata", updateAudioControls, { once: true });
      audio.addEventListener("ended", () => {
        if (requestToken !== this.token) return;
        this.partIndex += 1;
        this.playPart(requestToken);
      }, { once: true });
      audio.addEventListener("error", () => {
        if (requestToken !== this.token) return;
        console.warn(`Audio file could not be played: ${path}`);
        this.playSpeech(this.title, this.text);
      }, { once: true });
      audio.play().then(updateAudioControls).catch(error => {
        if (requestToken !== this.token) return;
        console.error("Pre-recorded audio could not start:", error);
        this.playSpeech(this.title, this.text);
      });
    },
    speakSentence() {
      if (this.paused || this.sentenceIndex >= this.sentences.length) {
        if (this.sentenceIndex >= this.sentences.length) this.finish();
        return;
      }
      const token = ++this.token;
      const utterance = new SpeechSynthesisUtterance(this.sentences[this.sentenceIndex]);
      utterance.lang = state.language === "kn" ? "kn-IN" : "en-IN";
      utterance.voice = this.voice;
      utterance.rate = this.rate;
      utterance.onend = () => {
        if (token !== this.token || this.paused) return;
        this.sentenceIndex += 1;
        updateAudioControls();
        this.speakSentence();
      };
      utterance.onerror = event => {
        if (token !== this.token || event.error === "canceled" || event.error === "interrupted") return;
        showToast(t("speechError"));
        this.stop();
      };
      window.speechSynthesis.speak(utterance);
    },
    toggle() {
      if (!this.active) return;
      if (this.audio) {
        if (this.audio.paused) this.audio.play().then(() => updateAudioControls()).catch(error => {
          console.error("Audio could not resume:", error);
          showToast(t("audioError"));
        });
        else this.audio.pause();
      } else if (this.paused) {
        this.paused = false;
        this.speakSentence();
      } else {
        this.paused = true;
        this.token += 1;
        window.speechSynthesis.cancel();
      }
      updateAudioControls();
    },
    seek(direction) {
      if (this.audio) this.audio.currentTime = Math.max(0, Math.min(this.audio.duration || 0, this.audio.currentTime + direction * 10));
      else if (this.sentences.length) {
        this.sentenceIndex = Math.max(0, Math.min(this.sentences.length - 1, this.sentenceIndex + direction));
        this.paused = false;
        this.token += 1;
        window.speechSynthesis.cancel();
        this.speakSentence();
      }
      updateAudioControls();
    },
    replay() {
      if (this.audio) {
        this.partIndex = 0;
        this.audio.pause();
        this.audio.currentTime = 0;
        this.playPart(this.token);
      } else if (this.sentences.length) {
        this.sentenceIndex = 0;
        this.paused = false;
        this.token += 1;
        window.speechSynthesis.cancel();
        this.speakSentence();
      }
      updateAudioControls();
    },
    finish() {
      this.stop();
    },
    stop() {
      this.token += 1;
      if (this.audio) {
        this.audio.pause();
        this.audio.removeAttribute("src");
        this.audio.load();
      }
      if (this.audioUrl) URL.revokeObjectURL(this.audioUrl);
      this.audioUrl = null;
      if ("speechSynthesis" in window) window.speechSynthesis.cancel();
      this.audio = null;
      this.active = false;
      this.parts = [];
      this.partIndex = 0;
      this.sentences = [];
      this.sentenceIndex = 0;
      this.paused = false;
      this.text = "";
      const bar = audioPlayerElement;
      if (bar) bar.hidden = true;
      updateAudioControls();
    },
    setRate(rate) {
      this.rate = rate;
      if (this.audio) this.audio.playbackRate = rate;
    }
  };
  return player;
}

function splitSentences(text) {
  return text.split(/(?<=[.!?।])\s+/u).map(sentence => sentence.trim()).filter(Boolean);
}

function waitForVoices() {
  if (!("speechSynthesis" in window)) return Promise.resolve([]);
  const current = speechSynthesis.getVoices();
  if (current.length) return Promise.resolve(current);
  return new Promise(resolve => {
    const timer = setTimeout(() => {
      speechSynthesis.removeEventListener("voiceschanged", changed);
      resolve(speechSynthesis.getVoices());
    }, 4000);
    const changed = () => {
      clearTimeout(timer);
      resolve(speechSynthesis.getVoices());
    };
    speechSynthesis.addEventListener("voiceschanged", changed, { once: true });
  });
}

function updateAudioControls() {
  const bar = audioPlayerElement;
  if (!bar) return;
  const active = audioPlayer.active;
  document.body.classList.toggle("audio-playing", active);
  bar.hidden = !active;
  if (!active) return;
  bar.setAttribute("aria-label", t("audioPlayer"));
  const togglePaused = audioPlayer.paused || Boolean(audioPlayer.audio?.paused);
  const labels = {
    back: ["audioBack", "↶10"], toggle: [togglePaused ? "audioResume" : "audioPause", togglePaused ? "▶" : "⏸"],
    stop: ["audioStop", "■"], replay: ["audioReplay", "↻"], forward: ["audioForward", "10↷"]
  };
  bar.querySelector("#audio-title").textContent = `${t("audioPlaying")}: ${audioPlayer.title}`;
  for (const [action, [key, symbol]] of Object.entries(labels)) {
    const button = bar.querySelector(`[data-player="${action}"]`);
    button.textContent = symbol;
    button.setAttribute("aria-label", t(key));
    button.title = t(key);
  }
  bar.querySelector("label[for='audio-speed']").textContent = t("audioSpeed");
  bar.querySelector("#audio-speed").setAttribute("aria-label", t("audioSpeed"));
  const progress = bar.querySelector("#audio-progress");
  progress.setAttribute("aria-label", t("audioPlayer"));
  const time = bar.querySelector("#audio-time");
  if (audioPlayer.audio && Number.isFinite(audioPlayer.audio.duration)) {
    const partProgress = audioPlayer.audio.currentTime / audioPlayer.audio.duration;
    progress.value = (audioPlayer.partIndex + partProgress) / Math.max(1, audioPlayer.parts.length) * 100;
    time.textContent = `${Math.floor(audioPlayer.audio.currentTime)} / ${Math.floor(audioPlayer.audio.duration)} ${t("seconds")}`;
  } else {
    progress.value = audioPlayer.sentences.length ? audioPlayer.sentenceIndex / audioPlayer.sentences.length * 100 : 0;
    time.textContent = `${Math.min(audioPlayer.sentenceIndex + 1, audioPlayer.sentences.length)} / ${audioPlayer.sentences.length}`;
  }
}

async function downloadAudio() {
  const entries = audioManifest.filter(item => item.lang === state.language);
  if (!entries.length) {
    showToast(t("audioNotGenerated"));
    return;
  }
  const controller = new AbortController();
  audioDownloadController = controller;
  const progress = document.querySelector("#audio-download-progress");
  const downloadButton = main.querySelector('[data-action="download-audio"]');
  const cancelButton = main.querySelector('[data-action="cancel-audio-download"]');
  if (downloadButton) downloadButton.disabled = true;
  if (cancelButton) cancelButton.hidden = false;
  if (progress) progress.hidden = false;
  let completed = 0;
  try {
    const cache = await caches.open("easy-med-plus-v6");
    for (const entry of entries) {
      if (controller.signal.aborted) break;
      const url = new URL(entry.path.replace(/^\.\//, ""), location.href);
      if (!await cache.match(url.href)) {
        const response = await fetch(url.href, { signal: controller.signal });
        if (!response.ok) throw new Error(`Audio download failed (${response.status}): ${entry.path}`);
        await cache.put(url.href, response.clone());
      }
      completed += 1;
      if (progress) progress.textContent = t("downloadProgress").replace("{done}", completed).replace("{total}", entries.length);
    }
    if (controller.signal.aborted) {
      showToast(t("audioDownloadCancelled"));
    } else {
      showToast(t("audioDownloadComplete"));
    }
  } catch (error) {
    if (error.name === "AbortError") {
      showToast(t("audioDownloadCancelled"));
    } else {
      console.error("Offline audio download failed:", error);
      showToast(t("audioDownloadError"));
    }
  } finally {
    audioDownloadController = null;
    if (downloadButton) downloadButton.disabled = false;
    if (cancelButton) cancelButton.hidden = true;
  }
}

function cancelAudioDownload() {
  if (audioDownloadController) audioDownloadController.abort();
}

function addMonths(date, months) {
  const result = new Date(date);
  const day = result.getDate();
  result.setMonth(result.getMonth() + months);
  if (result.getDate() < day) result.setDate(0);
  return result;
}

function addDays(date, days) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

async function askNotificationPermission() {
  if (!("Notification" in window) || Notification.permission !== "default") return;
  try {
    await Notification.requestPermission();
  } catch (error) {
    console.error("Notification permission could not be requested:", error);
  }
}

main.addEventListener("click", event => {
  const target = event.target.closest("[data-action]");
  if (!target) return;
  const action = target.dataset.action;
  if (action === "language") setLanguage(target.dataset.language);
  if (action === "navigate") openPage(target.dataset.page);
  if (action === "home") openPage("home");
  if (action === "category") {
    state.categoryIndex = Number(target.dataset.index);
    openPage("guide");
  }
  if (action === "start-symptoms") {
    state.problem = target.dataset.problem;
    state.answers = [];
    openPage("symptom-question");
  }
  if (action === "answer") {
    state.answers.push(target.dataset.answer);
    const problem = getCurrentProblem();
    openPage(problem && state.answers.length >= problem.questions.length ? "symptom-result" : "symptom-question");
  }
  if (action === "question-back") {
    if (state.answers.length) state.answers.pop();
    openPage("symptom-question");
  }
  if (action === "play-audio") audioPlayer.play(target.dataset.audioKey, target.dataset.audioTitle, target.dataset.audioText);
  if (action === "speak") speak(main.innerText);
  if (action === "download-audio") downloadAudio();
  if (action === "cancel-audio-download") cancelAudioDownload();
  if (action === "sms-try") sendSmsCommand(target.dataset.command);
  if (action === "sms-clear") {
    state.smsMessages = [];
    state.smsAssessment = null;
    render();
  }
  if (action === "delete-reminder") {
    state.reminders = state.reminders.filter(item => item.id !== target.dataset.id);
    persist();
    render();
  }
  if (action === "clear-data") {
    if (window.confirm(t("clearConfirm"))) {
      audioPlayer.stop();
      localStorage.removeItem(STORAGE_KEY);
      state.language = "";
      state.textSize = "normal";
      state.reminders = [];
      state.contact = null;
      state.page = "language";
      render();
      showToast(t("dataCleared"));
    }
  }
});

bottomNav.addEventListener("click", event => {
  const target = event.target.closest("[data-page]");
  if (target) openPage(target.dataset.page);
});

main.addEventListener("change", event => {
  const target = event.target;
  if (target.dataset.action === "district") {
    state.selectedDistrict = target.value;
    render();
  }
  if (target.dataset.action === "facility-type") {
    state.selectedFacilityType = target.value;
    render();
  }
  if (target.dataset.action === "settings-language") {
    cancelAudioDownload();
    audioPlayer.stop();
    state.language = target.value;
    content = window.easyMedContent[state.language];
    persist();
    render();
  }
  if (target.dataset.action === "text-size") {
    state.textSize = target.value;
    persist();
    render();
  }
});

main.addEventListener("input", event => {
  if (event.target.dataset.action !== "facility-search") return;
  state.facilitySearch = event.target.value;
  const cursor = event.target.selectionStart;
  render();
  const input = main.querySelector("[data-action='facility-search']");
  input.focus();
  input.setSelectionRange(cursor, cursor);
});

main.addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.target;
  const fields = new FormData(form);
  if (form.id === "sms-form") {
    sendSmsCommand(String(fields.get("command") || ""));
    return;
  }
  if (form.id === "contact-form") {
    const phone = String(fields.get("phone") || "").trim();
    if (!/^[+0-9 ()-]{8,16}$/.test(phone)) {
      showToast(t("invalidPhone"));
      return;
    }
    state.contact = { name: String(fields.get("name") || "").trim(), phone };
    persist();
    render();
    showToast(t("saveContact"));
  }
  if (form.id === "reminder-form") {
    const title = String(fields.get("title") || "").trim();
    const date = String(fields.get("date") || "");
    if (!title || !date) return;
    state.reminders.push({ id: crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`, title, date });
    persist();
    await askNotificationPermission();
    render();
    showToast(t("saveReminder"));
  }
  if (form.id === "vaccine-form") {
    const dob = String(fields.get("dob") || "");
    const birthDate = new Date(`${dob}T00:00:00`);
    if (!dob || Number.isNaN(birthDate.getTime()) || birthDate > new Date()) {
      showToast(t("invalidDate"));
      return;
    }
    state.reminders = state.reminders.filter(item => item.kind !== "vaccine-schedule");
    const visits = [
      { days: 0, label: t("birth") },
      { days: 42, label: t("weekSix") },
      { days: 70, label: t("weekTen") },
      { days: 98, label: t("weekFourteen") },
      ...[9, 16, 24, 60, 120, 192].map(months => ({ months, label: `${months} ${t("months")}` }))
    ];
    visits.forEach(({ days, months, label }) => {
      const visitDate = days !== undefined ? addDays(birthDate, days) : addMonths(birthDate, months);
      const iso = `${visitDate.getFullYear()}-${String(visitDate.getMonth() + 1).padStart(2, "0")}-${String(visitDate.getDate()).padStart(2, "0")}`;
      state.reminders.push({
        id: `${Date.now()}-${days ?? months}-${Math.random()}`,
        kind: "vaccine-schedule",
        title: `${t("vaccineReminder")} (${label})`,
        date: iso
      });
    });
    persist();
    await askNotificationPermission();
    render();
    showToast(t("vaccinePlanAdded"));
  }
});

headerLanguage.addEventListener("change", () => {
  cancelAudioDownload();
  audioPlayer.stop();
  if (state.page === "language") setLanguage(headerLanguage.value);
  else {
    state.language = headerLanguage.value;
    content = window.easyMedContent[state.language];
    persist();
    render();
  }
});

sosFab.addEventListener("click", () => openPage("sos"));
document.querySelector("#audio-player").addEventListener("click", event => {
  const action = event.target.closest("[data-player]")?.dataset.player;
  if (action === "back") audioPlayer.seek(-1);
  if (action === "forward") audioPlayer.seek(1);
  if (action === "toggle") audioPlayer.toggle();
  if (action === "stop") audioPlayer.stop();
  if (action === "replay") audioPlayer.replay();
});
document.querySelector("#audio-speed").addEventListener("change", event => audioPlayer.setRate(Number(event.target.value)));

function splitSmsReply(text) {
  const limit = state.language === "kn" ? 64 : 150;
  const words = text.split(/\s+/);
  const chunks = [];
  let chunk = "";
  for (const word of words) {
    if (chunk && `${chunk} ${word}`.length > limit) {
      chunks.push(chunk);
      chunk = word;
    } else chunk = chunk ? `${chunk} ${word}` : word;
  }
  if (chunk) chunks.push(chunk);
  return chunks.map((part, index) => chunks.length > 1 ? `${index + 1}/${chunks.length} ${part}` : part);
}

function sendSmsCommand(rawCommand) {
  const raw = rawCommand.trim();
  if (!raw) return;
  state.smsMessages.push({ from: "user", text: raw });
  const command = raw.toLocaleUpperCase();
  let response = "";
  if (state.smsAssessment && /^(YES|NO|Y|N)$/i.test(command)) {
    const assessment = state.smsAssessment;
    assessment.answers.push(command === "YES" || command === "Y" ? "yes" : "no");
    const problem = symptomData.problems.find(item => item.id === assessment.problem);
    if (assessment.answers.length < problem.questions.length) {
      const question = problem.questions[assessment.answers.length];
      response = `${t("smsQuestion")} ${assessment.answers.length + 1}/5: ${t(`symptomQuestions.${question.id}`)}`;
    } else {
      const severity = assessment.answers.reduce((highest, answer, index) => {
        const flagged = answerSeverity(problem.questions[index], answer);
        return flagged && symptomData.levels[flagged] > symptomData.levels[highest] ? flagged : highest;
      }, "green");
      response = content.symptomAdvice[problem.id][severity].sms;
      state.smsAssessment = null;
    }
  } else if (command === "HELP") {
    response = `${t("smsHelpReply")} HELP, FEVER, COUGH, LOOSE, INJURY, PREG, CHILD, PHC <district>, SOS.`;
  } else if (command === "SOS") {
    response = `${t("smsEmergencyReply")} 108 / 112. ${t("smsHealthReply")} 104.`;
  } else if (command.startsWith("PHC")) {
    const query = raw.replace(/^PHC\s*/i, "").trim().toLowerCase();
    const district = facilitiesData.districts.find(item =>
      item.name_en.toLowerCase() === query || item.name_kn.toLowerCase() === query || item.id === query
    );
    if (!district) response = t("smsDistrictNotFound");
    else {
      const centres = getFacilityRecords().filter(item => item.district === district.id && item.type === "PHC");
      response = centres.length ? centres.map(item => `${item.name_en}${isValidPhone(item.phone) ? ` ${item.phone}` : ""}`).join("; ") : t("moreFacilitiesSoon");
    }
  } else {
    const problemId = { FEVER: "fever", COUGH: "cough", LOOSE: "stomach", INJURY: "injury", PREG: "pregnancy", CHILD: "child" }[command];
    if (problemId) {
      state.smsAssessment = { problem: problemId, answers: [] };
      const question = symptomData.problems.find(item => item.id === problemId).questions[0];
      response = `${t("smsQuestion")} 1/5: ${t(`symptomQuestions.${question.id}`)}`;
    } else if (/^(YES|NO|Y|N)$/i.test(command)) response = t("smsStartFirst");
    else response = t("smsUnknown");
  }
  state.smsMessages.push(...splitSmsReply(response).map(text => ({ from: "app", text })));
  render();
  const chat = main.querySelector("#sms-chat-messages");
  if (chat) chat.scrollTop = chat.scrollHeight;
  const input = main.querySelector("#sms-input");
  if (input) input.value = "";
}

window.addEventListener("online", () => {
  updateNetworkStatus();
  if (navigator.serviceWorker && navigator.serviceWorker.controller) {
    navigator.serviceWorker.controller.postMessage({ type: "CHECK_CONTENT" });
  }
});
window.addEventListener("offline", updateNetworkStatus);
window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  window.installPrompt = event;
});
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("./sw.js").then(registration => {
    if (navigator.onLine && navigator.serviceWorker.controller) {
      navigator.serviceWorker.controller.postMessage({ type: "CHECK_CONTENT" });
    }
    registration.update().catch(error => console.error("Service worker update check failed:", error));
  }).catch(error => console.error("Offline support could not be installed:", error));
  navigator.serviceWorker.addEventListener("message", event => {
    if (event.data?.type === "CONTENT_UPDATED") {
      document.querySelector("#update-notice").hidden = false;
      document.querySelector("#update-notice").textContent = t("updatedMessage");
    }
  });
}

async function start() {
  readSavedState();
  try {
    const [english, language, symptoms, facilities] = await Promise.all([
      fetch("./data/en.json").then(response => { if (!response.ok) throw new Error("English content could not be loaded."); return response.json(); }),
      fetch("./data/kn.json").then(response => { if (!response.ok) throw new Error("Kannada content could not be loaded."); return response.json(); }),
      fetch("./data/symptoms.json").then(response => { if (!response.ok) throw new Error("Symptom guidance could not be loaded."); return response.json(); }),
      fetch("./data/facilities.json").then(response => { if (!response.ok) throw new Error("Facility data could not be loaded."); return response.json(); })
    ]);
    window.easyMedContent = { en: english, kn: language };
    if (fileWarningBanner) {
      fileWarningBanner.textContent = `${english.fileWarning} / ${language.fileWarning}`;
    }
    symptomData = symptoms;
    facilitiesData = facilities;
    try {
      const response = await fetch("./audio/manifest.json");
      if (!response.ok) throw new Error(`Audio manifest request failed (${response.status})`);
      const manifest = await response.json();
      if (!manifest || !Array.isArray(manifest.files)) throw new Error("Audio manifest has an invalid shape");
      audioManifest = manifest.files.filter(item =>
        item && typeof item.key === "string" && typeof item.lang === "string" &&
        typeof item.path === "string"
      );
    } catch (error) {
      console.error("Easy Med+ audio manifest could not be loaded:", error);
      audioManifest = [];
    }
    state.language = state.language || "";
    content = window.easyMedContent[state.language] || english;
    if (!state.language) state.page = "language";
    else state.page = "home";
    render();
    if ("Notification" in window && Notification.permission === "granted") {
      const due = state.reminders.filter(item => item.date === todayString());
      due.forEach(item => new Notification(t("reminderDue"), { body: item.title, icon: "./icons/icon.svg" }));
    }
  } catch (error) {
    console.error("Easy Med+ could not load its bundled content:", error);
    main.innerHTML = `<section class="card"><h1>Easy Med+</h1></section>`;
  }
}

start();
