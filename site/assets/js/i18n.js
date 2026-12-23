/**
 * Every word the interface says, in French and English.
 *
 * Lesson content (titles, questions, scripts, exercises) comes from the API in
 * the chosen language; this file holds only the interface around it. Nothing
 * here promises income, success or a qualification.
 */

const STRINGS = {
  fr: {
    seriesTitle: "Les leçons",
    skip: "Aller au contenu",
    navLessons: "Les leçons",
    navProgress: "Ma progression",
    navSignIn: "Se connecter",
    navSignUp: "Créer un compte",
    navSignOut: "Se déconnecter",
    langSwitch: "English",
    langSwitchLabel: "Read in English",

    heroQuestion: "Apprends à construire, une leçon courte à la fois.",
    heroLead:
      "Des leçons courtes, en mots simples, avec des exemples de tous les jours et des petites questions. Chaque leçon se termine par un exercice écrit que tu fais pour toi.",
    heroStart: "Commencer la première leçon",
    heroContinue: "Reprendre où j'en étais",

    pathTitle: "Le parcours",
    pathIntro: "Dans chaque cours, les leçons se suivent : chacune s'appuie sur ce que tu as écrit dans la précédente.",
    pathEmpty:
      "Aucune leçon n'est encore publiée. Elles le seront dès que les scripts et les vidéos seront prêts.",
    free: "Gratuite",
    paid: "Programme complet",
    done: "Faite",
    locked: "Réservée au programme complet",
    open: "Ouvrir",

    honestTitle: "Ce que ce parcours n'est pas",
    honest: [
      "Ce n'est pas une promesse de revenus. Personne ne peut te la faire honnêtement.",
      "Ce n'est pas un diplôme ni une certification. C'est un travail que tu fais sur toi.",
      "Ce n'est pas une méthode secrète. Ce sont des questions simples, posées dans le bon ordre, et des exercices qui t'obligent à répondre par écrit.",
    ],

    accessTitle: "Accès",
    accessFree: "Les leçons marquées « gratuite » s'ouvrent avec ou sans compte. Un compte garde tes réponses.",
    accessPaid:
      "Les autres leçons forment un programme complet. Il n'est pas encore en vente en ligne : l'accès est ouvert à la main, personne par personne.",
    accessContact: "Écrire à Yvana pour rejoindre le programme",

    signUpTitle: "Créer ton compte",
    signUpLead: "Ton compte garde tes réponses et ta progression. Personne d'autre ne les voit.",
    signInTitle: "Te connecter",
    email: "Adresse e-mail",
    fullName: "Ton nom (facultatif)",
    password: "Mot de passe",
    passwordHint: "Au moins 12 caractères.",
    signUpSubmit: "Créer mon compte",
    signInSubmit: "Me connecter",
    haveAccount: "Tu as déjà un compte ?",
    noAccount: "Pas encore de compte ?",
    otherOrg:
      "Tu es connecté avec un compte d'une autre organisation. Déconnecte-toi, puis connecte-toi avec ton compte du parcours.",

    lessonOf: (n, total) => `Leçon ${n} sur ${total}`,
    centralQuestion: "La question",
    objective: "Ce que vise la leçon",
    duration: "Durée",
    videoMissing: "La vidéo de cette leçon n'est pas encore en ligne. La leçon est ci-dessous, étape par étape.",
    videoLink: "Regarder la vidéo",
    scriptTitle: "La leçon, pas à pas",
    stepOf: (n, total) => `Étape ${n} sur ${total}`,
    stepPrev: "Précédent",
    stepNext: "Suivant",
    stepToExercise: "Passer à l'exercice",
    stepShowAll: "Tout afficher sur une page",
    stepShowSteps: "Revenir aux étapes",
    quizRight: "Oui.",
    quizWrong: "Pas tout à fait.",
    flipHint: "Touche la carte pour la retourner.",
    listenTitle: "Écoute d'abord",
    listenLead: "Un résumé audio de la leçon, généré par IA et écouté par Yvana avant d'être mis en ligne. Tout ce qu'il dit est aussi écrit plus bas.",
    deckTitle: "Révise en cartes",
    deckLead: "Lis le recto, réponds dans ta tête, puis retourne la carte.",
    deckOf: (n, total) => `Carte ${n} sur ${total}`,
    deckStep: (s) => `Que retenir de « ${s} » ?`,
    deckTurn: "Retourner la carte",
    deckKnew: "Je savais",
    deckAgain: "À revoir",
    deckDone: (n) => `Fini. Tu as revu les ${n} cartes.`,
    deckRestart: "Recommencer",
    lockedOrderTitle: "Fais d'abord l'exercice d'avant",
    lockedOrder: (n, title) => `Cette leçon s'ouvre quand l'exercice de la leçon ${n} est fait : « ${title} ».`,
    lockedOrderGo: "Aller à cette leçon",
    lockedOrderSignedOut: "Les leçons suivantes s'ouvrent une par une, quand l'exercice d'avant est fait. Il faut un compte pour enregistrer tes exercices.",
    nextLocked: "La leçon suivante s'ouvre quand cet exercice est fait.",
    lockedTitle: "Cette leçon fait partie du programme complet",
    lockedSignedOut: "Connecte-toi si tu as déjà accès.",
    exerciseTitle: "L'exercice",
    exerciseLead:
      "Réponds pour toi, honnêtement. Tu peux enregistrer à tout moment : chaque enregistrement est gardé, et la leçon compte comme faite quand toutes les conditions sont remplies.",
    exerciseSignedOut: "Crée un compte pour enregistrer tes réponses. Sans compte, rien n'est gardé.",
    save: "Enregistrer mes réponses",
    saving: "Enregistrement…",
    savedComplete: "Enregistré. Toutes les conditions sont remplies : la leçon est faite.",
    savedIncomplete: "Enregistré. Il reste ceci à compléter :",
    lastSaved: (when, rev) => `Dernier enregistrement : ${when} (version ${rev})`,
    addRow: "Ajouter une ligne",
    addEntry: "Ajouter",
    removeEntry: "Retirer",
    entry: (n) => `N° ${n}`,
    atLeastItems: (n) => `Au moins ${n}.`,
    atLeastSentences: (n) => `Au moins ${n} phrases.`,
    atLeastChars: (n) => `Au moins ${n} caractères.`,
    needsNumber: "Avec un nombre en chiffres.",
    optional: "Facultatif",
    yes: "Oui",
    no: "Non",
    nextLesson: "Leçon suivante",
    backToPath: "Retour au parcours",

    progressTitle: "Ta progression",
    progressCount: (done, total) => `${done} leçon${done > 1 ? "s" : ""} faite${done > 1 ? "s" : ""} sur ${total}`,
    progressNone: "Tu n'as encore terminé aucune leçon. Commence par la première.",

    notFound: "Cette page n'existe pas.",
    errorGeneric: "Quelque chose n'a pas fonctionné. Réessaie dans un instant.",
    errorOffline: "Le serveur ne répond pas. Vérifie ta connexion, puis réessaie.",
    errorEmailTaken: "Cette adresse a déjà un compte. Connecte-toi.",
    errorBadLogin: "Adresse ou mot de passe incorrect.",
    errorTooMany: "Trop d'essais. Attends une minute, puis réessaie.",
    errorInvalid: "Vérifie les champs : l'adresse doit être valide et le mot de passe faire au moins 12 caractères.",
    footer:
      "Un parcours d'Affriee Darele Yvana. Pas de promesse de revenus, pas de diplôme : des questions et du travail écrit.",
  },

  en: {
    seriesTitle: "Lessons",
    skip: "Skip to content",
    navLessons: "Lessons",
    navProgress: "My progress",
    navSignIn: "Sign in",
    navSignUp: "Create an account",
    navSignOut: "Sign out",
    langSwitch: "Français",
    langSwitchLabel: "Lire en français",

    heroQuestion: "Learn to build, one short lesson at a time.",
    heroLead:
      "Short lessons in simple words, with everyday examples and quick questions. Each lesson ends with a written exercise you do for yourself.",
    heroStart: "Start the first lesson",
    heroContinue: "Continue where I left off",

    pathTitle: "The path",
    pathIntro: "In each course, the lessons build on each other: each one uses what you wrote in the one before.",
    pathEmpty: "No lesson is published yet. They will be once the scripts and videos are ready.",
    free: "Free",
    paid: "Full programme",
    done: "Done",
    locked: "Part of the full programme",
    open: "Open",

    honestTitle: "What this is not",
    honest: [
      "It is not a promise of income. Nobody can honestly make you one.",
      "It is not a degree or a certification. It is work you do on yourself.",
      "It is not a secret method. It is simple questions, asked in the right order, and exercises that make you answer in writing.",
    ],

    accessTitle: "Access",
    accessFree: "Lessons marked free open with or without an account. An account keeps your answers.",
    accessPaid:
      "The other lessons make up a full programme. It is not on sale online yet: access is opened by hand, one person at a time.",
    accessContact: "Write to Yvana to join the programme",

    signUpTitle: "Create your account",
    signUpLead: "Your account keeps your answers and your progress. Nobody else can see them.",
    signInTitle: "Sign in",
    email: "Email address",
    fullName: "Your name (optional)",
    password: "Password",
    passwordHint: "At least 12 characters.",
    signUpSubmit: "Create my account",
    signInSubmit: "Sign in",
    haveAccount: "Already have an account?",
    noAccount: "No account yet?",
    otherOrg:
      "You are signed in with an account from another organization. Sign out, then sign in with your course account.",

    lessonOf: (n, total) => `Lesson ${n} of ${total}`,
    centralQuestion: "The question",
    objective: "What the lesson aims for",
    duration: "Length",
    videoMissing: "This lesson's video is not online yet. The lesson is below, step by step.",
    videoLink: "Watch the video",
    scriptTitle: "The lesson, step by step",
    stepOf: (n, total) => `Step ${n} of ${total}`,
    stepPrev: "Back",
    stepNext: "Next",
    stepToExercise: "Go to the exercise",
    stepShowAll: "Show everything on one page",
    stepShowSteps: "Back to steps",
    quizRight: "Yes.",
    quizWrong: "Not quite.",
    flipHint: "Tap the card to turn it over.",
    listenTitle: "Listen first",
    listenLead: "An audio summary of the lesson, made with AI and listened to by Yvana before it went online. Everything it says is also written below.",
    deckTitle: "Review with cards",
    deckLead: "Read the front, answer in your head, then turn the card over.",
    deckOf: (n, total) => `Card ${n} of ${total}`,
    deckStep: (s) => `What should you remember from "${s}"?`,
    deckTurn: "Turn the card over",
    deckKnew: "I knew it",
    deckAgain: "Again",
    deckDone: (n) => `Done. You reviewed all ${n} cards.`,
    deckRestart: "Start over",
    lockedOrderTitle: "Do the exercise before this one first",
    lockedOrder: (n, title) => `This lesson opens when the exercise of lesson ${n} is done: "${title}".`,
    lockedOrderGo: "Go to that lesson",
    lockedOrderSignedOut: "The next lessons open one by one, once the exercise before is done. You need an account to save your exercises.",
    nextLocked: "The next lesson opens when this exercise is done.",
    lockedTitle: "This lesson is part of the full programme",
    lockedSignedOut: "Sign in if you already have access.",
    exerciseTitle: "The exercise",
    exerciseLead:
      "Answer for yourself, honestly. You can save at any time: every save is kept, and the lesson counts as done once every condition is met.",
    exerciseSignedOut: "Create an account to save your answers. Without one, nothing is kept.",
    save: "Save my answers",
    saving: "Saving…",
    savedComplete: "Saved. Every condition is met: this lesson is done.",
    savedIncomplete: "Saved. Still to complete:",
    lastSaved: (when, rev) => `Last saved ${when} (version ${rev})`,
    addRow: "Add a line",
    addEntry: "Add",
    removeEntry: "Remove",
    entry: (n) => `No. ${n}`,
    atLeastItems: (n) => `At least ${n}.`,
    atLeastSentences: (n) => `At least ${n} sentences.`,
    atLeastChars: (n) => `At least ${n} characters.`,
    needsNumber: "Include a number in digits.",
    optional: "Optional",
    yes: "Yes",
    no: "No",
    nextLesson: "Next lesson",
    backToPath: "Back to the path",

    progressTitle: "Your progress",
    progressCount: (done, total) => `${done} of ${total} lesson${total > 1 ? "s" : ""} done`,
    progressNone: "You haven't finished a lesson yet. Start with the first one.",

    notFound: "This page doesn't exist.",
    errorGeneric: "Something didn't work. Try again in a moment.",
    errorOffline: "The server isn't answering. Check your connection, then try again.",
    errorEmailTaken: "That address already has an account. Sign in instead.",
    errorBadLogin: "Wrong email or password.",
    errorTooMany: "Too many attempts. Wait a minute, then try again.",
    errorInvalid: "Check the fields: the email must be valid and the password at least 12 characters.",
    footer: "A course by Affriee Darele Yvana. No promise of income, no degree: questions and written work.",
  },
};

const KEY = "dtc-locale";

// A link from a public page says which language it was in (?lang=fr). Take it
// once, then drop it from the address so the language button keeps working.
{
  const url = new URL(location.href);
  const asked = url.searchParams.get("lang");
  if (asked === "fr" || asked === "en") {
    localStorage.setItem(KEY, asked);
    url.searchParams.delete("lang");
    history.replaceState(null, "", url.pathname + url.search + url.hash);
  }
}

export function getLocale() {
  const saved = localStorage.getItem(KEY);
  if (saved === "fr" || saved === "en") return saved;
  // English first; French for a browser set to French.
  return navigator.language?.toLowerCase().startsWith("fr") ? "fr" : "en";
}

export function setLocale(l) {
  localStorage.setItem(KEY, l);
}

export function t(key, ...args) {
  const v = STRINGS[getLocale()][key];
  return typeof v === "function" ? v(...args) : v;
}
