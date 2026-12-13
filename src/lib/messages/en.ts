/** UI-4: every user-facing string lives here so i18n can be added later. */
export const messages = {
  brand: { name: "Techhub", parent: "by Exposition", tagline: "One place to discover every tech event in Sri Lanka." },
  auth: {
    continueWithGoogle: "Continue with Google",
    continueWithLinkedIn: "Continue with LinkedIn",
    signOut: "Sign out",
    signIn: "Log in",
    loginTitle: "Log in to Techhub",
    welcomeLead: "Get started with",
    continueWith: "Continue with",
    loginFailed: "Login failed. Please try again.",
    signedInAs: "Signed in as",
    sheetTitle: "Log in to continue",
    sheetBody: "You'll come straight back here afterwards.",
    sheetClose: "Close",
  },
  nav: {
    main: "Main navigation",
    legal: "Legal",
    menu: "Menu",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    home: "Home",
    about: "About",
    events: "Events",
    eventTypes: {
      meetups: "Meetup / Talk",
      workshops: "Workshop / Bootcamp",
      hackathons: "Hackathon & Competition",
      conferences: "Conference / Summit",
      careerFairs: "Career Fair",
      webinars: "Webinar",
      networking: "Networking / Social",
      exhibitions: "Exhibition / Showcase",
    },
    discover: "Discover",
    search: "Search events",
    submit: "Submit event",
  },
  accessibility: {
    skipToContent: "Skip to content",
  },
  notFound: {
    title: "Page not found",
    description: "The page you're looking for may have moved or no longer exists.",
    home: "Go home",
    explore: "Explore events",
  },
  pageError: {
    title: "This page couldn’t load",
    description: "A server error occurred. Try again.",
    retry: "Try again",
  },
  profile: {
    joined: "Joined",
    eventsHeading: "Published events",
    profileNavigation: "Profile sections",
    about: "About",
    editProfile: "Edit profile",
    submitEvent: "Post an event",
    publishedCount: (n: number) => `${n} ${n === 1 ? "published event" : "published events"}`,
    hostedBadge: (n: number) => `Hosted ${n} ${n === 1 ? "event" : "events"}`,
    upcoming: "Upcoming events",
    past: "Past events",
    noEvents: "No published events yet.",
    online: "Online",
    // FR-PRO-5
    roleLabel: { student: "Student", professional: "Professional", organiser: "Organiser", other: "Other" },
    links: { linkedin: "LinkedIn", github: "GitHub", website: "Website" },
    institution: "Institution",
    going: "Going to",
    comments: "Recent comments",
    commentOn: "on",
  },
  me: {
    title: "Me",
    viewProfile: "View public profile",
    mySubmissions: "My submissions",
    myPages: "My pages",
    dangerZone: "Delete account",
    dangerZoneBody: "Permanently delete your Techhub account and your personal data.",
    deleteAccount: "Delete account…",
  },
  // FR-LEGAL-3
  deleteAccount: {
    title: "Delete your account",
    intro: "This can't be undone. Deleting your account:",
    removes:
      "Removes your profile, handle, city, interests, institution requests, Interested/Going marks and page follows.",
    anonymises:
      "Keeps your comments and the events you submitted, but shows them as \"Deleted user\" instead of your name.",
    signsOut: "Signs you out. You can sign up again later, but as a new account.",
    ownsPagesTitle: "Transfer your pages first",
    ownsPagesBody:
      "You own these pages. Transfer each one to another member, or ask a Techhub admin to, before you delete your account:",
    confirmLabel: (handle: string) => `Type your handle, ${handle}, to confirm`,
    confirmMismatch: "That doesn't match your handle.",
    submit: "Delete my account",
    deleting: "Deleting…",
    cancel: "Cancel",
    ownsPage: "You still own a page. Transfer it to another member, or ask a Techhub admin to, then try again.",
    doneTitle: "Your account has been deleted",
    doneBody: "Your profile and personal data are gone, and you've been signed out.",
    doneHome: "Back to Techhub",
  },
  submissions: {
    title: "My submissions",
    empty: "You haven't submitted any events yet.",
    submitFirst: "Submit an event",
    submitted: "Submitted",
    edit: "Edit",
    view: "View",
    reason: "Reason",
    status: {
      pending: "Pending review",
      approved: "Approved",
      rejected: "Rejected",
      cancelled: "Cancelled",
      removed: "Removed",
    },
  },
  // FR-SUB-11, FR-SUB-12, FR-PAGE-4 (#32): ownership transfer, self-service side.
  transfers: {
    inboxHeading: "Transfers waiting for you",
    inboxEmpty: "Nothing to accept right now.",
    offeredBy: "Offered by",
    accept: "Accept",
    decline: "Decline",
    transferAction: "Transfer",
    transferHeading: "Transfer ownership",
    toHandleLabel: "New owner's handle",
    toHandlePlaceholder: "e.g. alice",
    transferSubmit: "Send transfer",
    transferCancel: "Cancel",
    pendingTransfer: (handle: string) => `Transfer to @${handle} pending acceptance.`,
    cancelPending: "Cancel transfer",
    movedHeading: "Moved by an admin",
    movedTo: (handle: string) => `Moved to @${handle}`,
    movedReason: "Reason",
  },
  // FR-SUB-1..3, -7, FR-TYPE-1, -9 (#26): the submission form. Organisations, Prizes and FAQ/rules
  // sections, and per-type "details" fields (e.g. team size), are T1.5 - not rendered here yet.
  submit: {
    heading: "Share your event",
    intro: "Help Sri Lanka’s tech community discover your event.",
    typePickerLabel: "What kind of event is this?",
    typePickerHelp: "Pick a type to continue.",
    changeType: "Change type",
    title: "Title",
    summary: "Summary",
    summaryHelp: "20-300 characters, in your own words - used on cards and search results.",
    description: "Description",
    descriptionHelp: "Markdown, up to 10,000 characters.",
    starts: "Starts (Sri Lanka time)",
    ends: "Ends (Sri Lanka time)",
    dateTimePlaceholder: "MM/DD/YYYY  HH:MM AM/PM",
    mode: "Format",
    modeInPerson: "In person",
    modeOnline: "Online",
    modeHybrid: "Hybrid",
    venueName: "Venue",
    address: "Address",
    city: "City",
    cityHelp: "Lowercase slug, e.g. colombo.",
    onlineUrl: "Online link",
    onlineUrlHelp: "Leave empty and we'll show \"Link shared after registering\".",
    registrationMode: "Registration",
    registrationModeUrl: "Via a link",
    registrationModeNone: "Free entry, no registration",
    registrationUrl: "Registration link",
    subtype: "Subtype",
    subtypeNone: "None",
    topics: "Topics",
    topicsHelp: "Choose 1 to 3.",
    hostLabel: "Hosted by",
    hostJustMe: "Just me",
    hostInstitution: "Host institution",
    hostInstitutionNone: "None",
    hostInstitutionHelp: "Optional. An admin verifies this when the event is reviewed.",
    coverLabel: "Cover image",
    coverHelp: "JPEG, PNG or WebP, up to 20 MB. We crop to 16:9, resize to 1280px wide and convert to WebP.",
    coverUploading: "Processing and uploading…",
    coverUploaded: "Cover image added.",
    coverRemove: "Remove",
    coverTooLarge: "Must be 20 MB or smaller.",
    coverWrongType: "Must be a JPEG, PNG or WebP image.",
    coverProcessFailed: "Couldn't process that image. Try a different one.",
    coverUploadFailed: "Couldn't upload that image. You can add one later from the edit page.",
    photoAlbumUrl: "Photo album link",
    photoAlbumUrlHelp:
      "Link to photos from past editions (Facebook, Flickr, Google Photos). We link to it; we don't host photos.",
    price: "Price (LKR)",
    priceHelp: "Leave empty if the price isn't set, 0 if it's free.",
    capacity: "Capacity",
    tags: "Tags",
    tagsHelp: "Comma-separated, up to 5.",
    noteLabel: "Note to admins",
    noteHelp: "Not shown publicly - anything the reviewer should know.",
    peopleSectionTitle: "People",
    peopleHelp: "Speakers, instructors, judges, mentors, panelists or hosts.",
    peopleMaxReached: (max: number) => `Maximum of ${max} people reached.`,
    addPerson: "Add a person",
    removePerson: "Remove",
    personName: "Name",
    personRole: "Role",
    personTitle: "Title or organisation (optional)",
    personPhoto: "Photo (optional, 1:1 WebP)",
    personPhotoUpload: "Upload photo",
    personPhotoRemove: "Remove photo",
    personLink: "Link (https://)",
    personLinkHelp: "Optional. Must be a valid https:// URL.",
    personConsent: "I confirm this person agreed to appear on this event",
    roleSpeaker: "Speaker",
    roleInstructor: "Instructor",
    roleJudge: "Judge",
    roleMentor: "Mentor",
    rolePanelist: "Panelist",
    roleHost: "Host",
    scheduleSectionTitle: "Schedule",
    scheduleHelp: "The agenda or flow of the event.",
    scheduleMaxReached: (max: number) => `Maximum of ${max} schedule items reached.`,
    addScheduleItem: "Add a schedule item",
    removeScheduleItem: "Remove",
    scheduleStarts: "Starts (Sri Lanka time)",
    scheduleEnds: "Ends (optional)",
    scheduleTitle: "Title",
    scheduleDescription: "Description (optional)",
    scheduleDescriptionHelp: "Plain text, max 500 characters.",
    scheduleTrack: "Track (optional)",
    schedulePeople: "People involved",
    schedulePeopleHelp: "Select from this event's people list.",
    orgsSectionTitle: "Organisations",
    orgsHelp: "Sponsors, partners or exhibiting companies.",
    orgsMaxReached: (max: number) => `Maximum of ${max} organisations reached.`,
    addOrg: "Add an organisation",
    orgName: "Organisation name",
    orgKind: "Kind",
    orgKindSponsor: "Sponsor",
    orgKindPartner: "Partner",
    orgKindExhibitor: "Exhibiting company",
    orgTier: "Tier (optional)",
    orgLogo: "Logo (optional, 1:1 WebP)",
    orgLogoUpload: "Upload logo",
    orgLogoRemove: "Remove logo",
    orgLink: "Website (https://, optional)",
    orgBooth: "Booth (optional)",
    orgSlot: "Time slot (Sri Lanka time, optional)",
    prizesSectionTitle: "Prizes",
    prizesHelp: "Cash or non-cash prizes for winners.",
    prizesMaxReached: (max: number) => `Maximum of ${max} prizes reached.`,
    addPrize: "Add a prize",
    prizePlace: "Place label",
    prizeAmount: "Amount in LKR (optional)",
    prizeDescription: "Description (optional)",
    faqsSectionTitle: "FAQ & rules",
    faqsHelp: "Frequently asked questions or event rules (plain text).",
    faqsMaxReached: (max: number) => `Maximum of ${max} FAQ/rule items reached.`,
    addFaq: "Add an FAQ or rule",
    faqKind: "Kind",
    faqKindFaq: "FAQ",
    faqKindRule: "Rule",
    faqQuestion: "Question or rule title",
    faqAnswer: "Answer or details (optional)",
    detailsSectionTitle: "Event specifics",
    detailsSectionHelp: "Additional structured details for this event type.",
    detailPrerequisites: "Prerequisites (optional)",
    detailWhatToBring: "What to bring (optional)",
    detailLevel: "Level",
    detailLevelOptions: { beginner: "Beginner", intermediate: "Intermediate", advanced: "Advanced", all: "All levels" } as Record<string, string>,
    detailTeamSizeMin: "Min team size",
    detailTeamSizeMax: "Max team size",
    detailEligibility: "Eligibility (optional)",
    detailSubmissionDeadline: "Submission deadline (Sri Lanka time, optional)",
    detailAudience: "Target audience (optional)",
    detailCvRequired: "CV required",
    detailPlatform: "Platform (optional)",
    detailStage: "Stage",
    detailStageOptions: { idea: "Idea", mvp: "MVP" } as Record<string, string>,
    detailInvestorJudging: "Investor judging",
    detailCtfFormat: "CTF format",
    detailCtfFormatOptions: { jeopardy: "Jeopardy", attack_defense: "Attack-Defense", mixed: "Mixed" } as Record<string, string>,
    detailPlatformUrl: "Platform link (https://, optional)",
    detailDatasetProvided: "Dataset provided",
    detailHardware: "Hardware",
    detailHardwareOptions: { provided: "Provided", bring_your_own: "Bring your own", mixed: "Mixed" } as Record<string, string>,
    detailRulesUrl: "Rules PDF link (https://, optional)",
    detailAnyOption: "Not specified",
    detailYes: "Yes",
    detailNo: "No",
    hackathonDetailsHelp:
      "Prizes, Organisations and FAQ/rules are not yet available. Put that information in the full description for now.",
    careerFairDetailsHelp:
      "Companies, Schedule and FAQ are not yet fully structured. Put additional details in the full description for now.",
    typeSwitchWarning: "Switching type will remove People/Schedule entries it doesn't use. Continue?",
    originalContentWarning:
      "Write the summary in your own words - please don't paste it from your event page or poster.",
    submit: "Submit event",
    submitting: "Submitting…",
    submittedPending: "Submitted - usually reviewed within 24 hours.",
    submittedPublished: "Published - your event is live.",
    sectionsWarning: "Saved, but a note or a section couldn't be saved. Add it from the edit page.",
    viewEvent: "View your event",
    turnstileMissing: "The anti-spam check is not configured, so submissions are closed. Please tell the Techhub team.",
    viewSubmissions: "View my submissions",
  },
  // FR-PAGE-2 (#31): create a page (club, company, community or event series).
  pageCreate: {
    heading: "Create a page",
    intro: "For a club, company, community or event series that posts events under its own name.",
    name: "Name",
    handle: "Handle",
    handleHelp: "3 to 30 characters: lowercase letters, numbers and _. This becomes your page's URL.",
    type: "Type",
    typeUniversityClub: "University club",
    typeCompany: "Company",
    typeCommunity: "Community",
    typeEventSeries: "Event series",
    description: "Short description",
    descriptionHelp: "1 to 300 characters.",
    logo: "Logo",
    logoHelp: "JPEG, PNG or WebP. We crop to a square and convert to WebP.",
    logoUploading: "Processing and uploading…",
    logoUploaded: "Logo added.",
    logoRemove: "Remove",
    logoRequired: "A logo is required.",
    logoTooLarge: "Must be 20 MB or smaller.",
    logoWrongType: "Must be a JPEG, PNG or WebP image.",
    logoProcessFailed: "Couldn't process that image. Try a different one.",
    logoUploadFailed: "Couldn't upload that image. Please try again.",
    website: "Website",
    linkedin: "LinkedIn",
    facebook: "Facebook",
    instagram: "Instagram",
    x: "X (Twitter)",
    youtube: "YouTube",
    github: "GitHub",
    contactEmail: "Public contact email",
    contactEmailHelp: "Optional. Shown on your page's profile.",
    city: "City",
    cityHelp: "Optional, lowercase slug, e.g. colombo.",
    submit: "Create page",
    submitting: "Creating…",
    submittedPending: "Submitted - usually reviewed within 24 hours.",
    viewPage: "View my pages",
    turnstileMissing: "The anti-spam check is not configured, so page creation is closed. Please tell the Techhub team.",
    myPagesHeading: "My pages",
    emptyPages: "You haven't created any pages yet.",
    statusPending: "Pending review",
    statusApproved: "Approved",
    statusRejected: "Rejected",
  },
  // FR-PAGE-1 (#31): the page profile at /p/[handle] (and its owner/admin preview).
  pageDetail: {
    pendingBanner: "This page is awaiting review - only you and admins can see this.",
    rejectedBanner: "This page was not approved - only you and admins can see this.",
    about: "About",
    links: "Links",
    contact: "Contact",
    city: "City",
    institution: "Institution",
  },
  // FR-SUB-8, -9 (#30): the owner's edit form. Type-specific fields (People, Schedule,
  // Organisations, Prizes, FAQ, type details) aren't editable here yet - see #26/#45.
  eventEdit: {
    heading: "Edit event",
    backToSubmissions: "Back to my submissions",
    title: "Title",
    summary: "Summary",
    description: "Description",
    descriptionHelp: "Markdown. Adding or changing a link here can send an approved event back to review.",
    starts: "Starts (Sri Lanka time)",
    ends: "Ends (Sri Lanka time)",
    mode: "Format",
    modeInPerson: "In person",
    modeOnline: "Online",
    modeHybrid: "Hybrid",
    venueName: "Venue",
    address: "Address",
    city: "City",
    cityHelp: "Lowercase slug, e.g. colombo.",
    onlineUrl: "Online link",
    registrationMode: "Registration",
    registrationModeUrl: "Via a link",
    registrationModeNone: "None",
    registrationUrl: "Registration link",
    photoAlbumUrl: "Photo album link",
    price: "Price (LKR)",
    priceHelp: "Leave empty if the price isn't set, 0 if it's free.",
    capacity: "Capacity",
    tags: "Tags",
    tagsHelp: "Comma-separated, up to 5.",
    peopleSectionTitle: "People",
    peopleHelp: "Speakers, instructors, judges, mentors, panelists or hosts.",
    scheduleSectionTitle: "Schedule",
    scheduleHelp: "The agenda or flow of the event.",
    orgsSectionTitle: "Organisations",
    orgsHelp: "Sponsors, partners or exhibiting companies.",
    prizesSectionTitle: "Prizes",
    prizesHelp: "Cash or non-cash prizes for winners.",
    faqsSectionTitle: "FAQ & rules",
    faqsHelp: "Frequently asked questions or event rules (plain text).",
    detailsSectionTitle: "Event specifics",
    detailsSectionHelp: "Additional structured details for this event type.",
    save: "Save changes",
    saving: "Saving…",
    saved: "Saved.",
    reReviewNotice: "This change will send the event back for review before it's public again.",
    dangerZone: "Danger zone",
    cancelEvent: "Cancel event",
    cancelHelp: "The event stays visible with a \"Cancelled\" banner; this cannot be undone.",
    cancelConfirm: "Cancel this event? This cannot be undone.",
    cancelling: "Cancelling…",
    cancelledNotice: "This event has been cancelled.",
  },
  home: {
    heroScroll: "Scroll to explore",
    aboutHeading: "What is Techhub?",
    aboutDescription: "Techhub connects Sri Lanka’s university tech community in one place. An Exposition initiative by the Industrial Management Science Students’ Association of the University of Kelaniya, it brings together hackathons, workshops, exhibitions, and conferences from across the island. Universities reach a wider audience, while students discover opportunities beyond their own campuses.",
    heroTypes: { meetup: "Meetup / Talk", workshop: "Workshop / Bootcamp", hackathon: "Hackathon & Competition", conference: "Conference / Summit", career: "Career Fair", webinar: "Webinar", networking: "Networking / Social", exhibition: "Exhibition / Showcase" },
    showcaseHeading: "Find your next tech event.",
    showcaseInterlude: "See what’s happening next.",
    hostingHeading: "Bring people together.",
    titleLead: "Tech Hub",
    wordmarkTech: "TECH",
    wordmarkHub: "HUB",
    titlePlace: "Tech Events in Sri Lanka.",
    introduction: "Find your next meetup, workshop, hackathon, or conference.",
    explore: "Explore events",
    upcoming: "Upcoming events",
    timeZone: "Sri Lanka time",
    allEvents: "All events",
    empty: "No events yet.",
    emptyFiltered: "No upcoming events match this filter.",
    clearFilters: "Clear filters",
    filters: "Filter upcoming events",
    thisWeek: "This week",
    thisWeekend: "This weekend",
    weekendEmpty: "No upcoming events this weekend.",
    weekendUnavailable: "Weekend events are temporarily unavailable.",
    viewWeekend: "View weekend events",
    submitYourEvent: "Submit your event",
    submitPrompt: "Hosting a tech event in Sri Lanka? Add it to Techhub.",
    free: "Free",
    colombo: "Colombo",
    online: "Online",
    meetup: "Meetup",
    hackathons: "Hackathons & Comps",
    workshop: "Workshop",
    conference: "Conference",
    allFilters: "All filters",
    allSubtypes: "All subtypes",
    search: "Search",
    filterButton: "Filters",
    viewOptions: "Event display",
    cardView: "Card view",
    listView: "List view",
    allFiltersTitle: "All filters",
    closeFilters: "Close filters",
    applyFilters: "Show events",
    filterIntro: "Find the events that fit your plans.",
    filterDetails: "Narrow your search",
    showMoreFilters: "More options",
    showFewerFilters: "Fewer options",
    filterMore: "More options",
    loadMore: "Load more",
    loading: "Loading events…",
    loadError: "Couldn’t load events. Try again.",
    loaded: (count: number) => `${count} more ${count === 1 ? "event" : "events"} loaded.`,
    renderedAt: "Rendered at",
  },
  heroEditor: {
    title: "Hero editor",
    open: "Edit hero",
    close: "Close editor",
    instructions: "Adjust the live preview, then copy your settings before reloading.",
    titleSize: "Tech Hub size",
    headlineSize: "Second line size",
    descriptionSize: "Description size",
    copyX: "Text left or right",
    copyY: "Text up or down",
    laptopSize: "Laptop size",
    laptopX: "Laptop left or right",
    laptopY: "Laptop up or down",
    copy: "Copy settings",
    reset: "Reset",
    resetDone: "Reset to the current design.",
    copied: "Copied. Paste these settings into the chat.",
    copyFallback: "Select and copy the settings below.",
    settings: "Hero settings to share",
    summary: "Techhub hero settings",
    viewport: (width: number, height: number) => `Viewport: ${width} × ${height}`,
  },
  search: {
    heading: "Search events",
    query: "Keywords",
    placeholder: "Try Flutter or a host name",
    filters: "Filters",
    type: "Event type",
    subtype: "Subtype",
    topic: "Topic",
    city: "City",
    institution: "Host institution",
    mode: "Mode",
    modes: { in_person: "In person", online: "Online", hybrid: "Hybrid" },
    price: "Price",
    free: "Free",
    date: "Event date (Sri Lanka time)",
    dates: { today: "Today", weekend: "This weekend", week: "This week", month: "This month", custom: "Custom range" },
    from: "From date",
    to: "Through date",
    past: "Include past events",
    any: "Any",
    submit: "Search events",
    clear: "Clear filters",
    results: "Results",
    ended: "Ended",
    empty: "No events match. Try a different keyword or remove a filter.",
    invalid: "Check the search filters. For a custom range, enter both dates in order.",
    unavailable: "Event search is temporarily unavailable. Try again in a moment.",
    filtersUnavailable: "Some filters are temporarily unavailable.",
    landing: "Browse the matching event page",
    pagination: "Search result pages",
    first: "First page",
    next: "Next page",
  },
  hostEvents: {
    upcoming: "Upcoming events",
    past: "Past events",
    emptyUpcoming: "No upcoming events from this host.",
    emptyPast: "No past events from this host.",
  },
  eventCard: {
    moreDetails: "More details",
    backToCard: "Back to card",
    viewEvent: "View event",
    unknownHost: "Host not listed",
    additionalTags: (count: number) => `${count} additional tags`,
    showMore: "Show more",
    showLess: "Show less",
    share: "Share",
    shareLabel: (title: string) => `Share ${title}`,
    copyLink: "Copy link",
    copied: "Link copied",
    eventLink: "Event link",
    shareWhatsapp: "WhatsApp",
    shareLinkedin: "LinkedIn",
    shareX: "X",
    calendar: "Add to calendar",
    calendarLabel: (title: string) => `Add to calendar: ${title}`,
    downloadCalendar: "Download .ics",
    googleCalendar: "Google Calendar",
  },
  verification: {
    badgeLabel: "Verified",
    badgeTitle: "Verified by Techhub",
    checklistTitle: "Verification criteria",
    checklist: [
      "Known organiser",
      "Identity confirmed through an official channel",
      "Record of legitimate events",
      "Ask the holder to enable 2-step verification on their Google or LinkedIn account",
    ],
    twoStepPromptTitle: "Turn on 2-step verification",
    twoStepPromptBody:
      "You now have verified trusted-publishing access on Techhub. Please turn on 2-step verification on your Google or LinkedIn account to help keep your account and events secure.",
    emailApprovedSubjectPrefix: "Techhub verification approved for",
    emailApprovedBodySuffix: "is now verified on Techhub.",
    emailRemovedSubjectPrefix: "Techhub verification removed for",
    emailRemovedBodySuffix:
      "Verification status has been removed. New events and edits will go through normal admin review.",
    defaultAccountLabel: "your account",
    defaultPageLabel: "your page",
    reconfirmNotice:
      "Verification was cleared after an ownership transfer and requires admin re-confirmation.",
    autoApproved: "Published immediately (trusted)",
    pendingReview: "Pending admin review",
  },
  eventEmpty: {
    noResults: "No results found",
    noEvents: "No upcoming events yet",
    tryDifferent: "Try a different search or clear your filters.",
    checkBack: "Check back soon for upcoming events.",
    clear: "Clear filters",
  },
  eventDetail: {
    countdownHeading: "Event starts in",
    countdownStarted: "This event has started",
    countdownUnits: { days: "Days", hours: "Hours", minutes: "Minutes", seconds: "Seconds" },
    relatedEventsHeading: "Related events",
    informationHeading: "Event information",
    registrationHeading: "Registration",
    breadcrumbHome: "Home",
    startsLabel: "Starts",
    endsLabel: "Ends",
    venueLabel: "Venue",
    viewMap: "View on map",
    onlineLabel: "Online",
    onlineLinkPending: "Link shared after registering",
    joinOnline: "Join online",
    priceLabel: "Price",
    freePrice: "Free",
    priceNotSet: "Price not specified",
    noRegistration: "No registration required",
    registrationUnavailable: "Registration link unavailable",
    formatLabel: "Format",
    formats: { in_person: "In person", online: "Online", hybrid: "Hybrid" },
    peopleHeading: "People",
    scheduleHeading: "Schedule",
    personRoles: { speaker: "Speaker", instructor: "Instructor", judge: "Judge", mentor: "Mentor", panelist: "Panelist", host: "Host" },
    capacityLabel: "Capacity",
    institutionLabel: "Host institution",
    hostedBy: "Hosted by",
    registerOn: "Register on",
    freeNoRegistration: "Free entry, no registration",
    aboutHeading: "About this event",
    sectionsHeading: "Event details",
    orgsHeading: "Organisations",
    prizesHeading: "Prizes",
    faqsHeading: "FAQ & rules",
    detailsHeading: "Specifics",
    orgKindHeadings: {
      sponsor: "Sponsors",
      partner: "Partners",
      exhibitor: "Exhibiting companies",
    } as Record<string, string>,
    faqKindLabels: {
      faq: "FAQ",
      rule: "Rule",
    } as Record<string, string>,
    roleHeadings: {
      speaker: "Speakers",
      instructor: "Instructors",
      judge: "Judges",
      mentor: "Mentors",
      panelist: "Panelists",
      host: "Hosts",
    } as Record<string, string>,
    photoAlbumHeading: "Photos from past editions",
    photoAlbumLink: "View the album on",
    pendingBanner: "Pending review — only visible to you and Techhub admins.",
    rejectedBanner: "Rejected — not publicly visible.",
    cancelledBanner: "Cancelled — this event will no longer take place.",
    endedBanner: (date: string) => `This event has ended. It ended on ${date}.`,
    goneTitle: "Event removed",
    goneBody: "This event has been removed for violating Techhub guidelines.",
    yes: "Yes",
    no: "No",
    reportLink: "Report this event",
  },
  // FR-RX-1, FR-RX-2: Interested/Going reactions.
  reactions: {
    interested: "Interested",
    going: "Going",
    interestedCount: "interested",
    goingCount: "going",
  },
  // FR-VER-7: reporting an event.
  report: {
    dialogTitle: "Report this event",
    reasonLabel: "What's wrong?",
    reasons: {
      scam: "Scam or suspicious link",
      wrong_info: "Wrong information",
      spam: "Spam",
      duplicate: "Duplicate of another event",
      other: "Other",
    },
    noteLabel: "Details (required for \"Other\")",
    notePlaceholder: "Tell us more…",
    submit: "Submit report",
    cancel: "Cancel",
    submitted: "Thanks, we'll take a look.",
    alreadyReported: "You've already reported this event.",
    rateLimited: "You've reported too many events today. Please try again tomorrow.",
  },
  // Labels for event_subtypes.details_schema properties (FR-TYPE-14..17), keyed by property name.
  subtypeFields: {
    audience: "Audience",
    ctf_format: "CTF format",
    cv_required: "CV required",
    dataset_provided: "Dataset provided",
    eligibility: "Eligibility",
    hardware: "Hardware",
    investor_judging: "Investor judging",
    level: "Level",
    platform: "Platform",
    platform_url: "Platform",
    prerequisites: "Prerequisites",
    rules_url: "Rules",
    stage: "Stage",
    submission_deadline: "Submission deadline",
    team_size_max: "Max team size",
    team_size_min: "Min team size",
    what_to_bring: "What to bring",
  },
  // FR-PRO-3, FR-PRO-4, NFR-PRIV-5: every optional field states its purpose where it is collected.
  profileForm: {
    editTitle: "Your profile",
    save: "Save changes",
    saved: "Saved.",
    saving: "Saving…",
    publicSection: "Shown on your public profile",
    privateSection: "Only you can see these",
    privacySection: "Privacy",
    displayName: "Display name",
    handle: "Handle",
    handleHelp: "Your profile address. You can change it once every 30 days; the old address stops working.",
    role: "Role",
    roleHelp: "Optional. Shown as a plain label on your profile so people know who they're talking to.",
    roleNone: "Prefer not to say",
    bio: "Bio",
    bioHelp: "Optional, up to 160 characters. Shown on your profile.",
    organisation: "Organisation",
    organisationHelp: "Optional, up to 80 characters. Where you work or study, shown on your profile.",
    links: "Links",
    linksHelp: "Optional. Shown on your profile.",
    linkedin: "LinkedIn",
    linkedinPlaceholder: "https://www.linkedin.com/in/your-name",
    github: "GitHub",
    githubPlaceholder: "https://github.com/your-name",
    website: "Website",
    websitePlaceholder: "https://…",
    city: "City",
    cityHelp: "Optional, never shown to anyone. Lets us show you events near you.",
    cityNone: "Not set",
    interests: "Interests",
    interestsHelp: "Optional, never shown to anyone. Powers the \"For you\" filter on the home feed.",
    showGoing: "Show events I'm going to",
    showGoingHelp: "Off by default. When on, your profile lists upcoming events you marked Going.",
    // FR-INST-3, FR-INST-4 (purpose text is the SRS wording; the privacy policy must say the same).
    institution: "Institution",
    institutionHelp:
      "Optional. We use this to show you events hosted by your institution. It isn't shown on your profile unless you turn that on.",
    institutionNone: "Not set",
    institutionOther: "Other, request it",
    institutionRequest: "Institution name",
    institutionRequestHelp:
      "We'll review it and add it to the list. Your institution stays empty until it's accepted.",
    institutionPending: "Waiting for review:",
    showInstitution: "Show my institution",
    showInstitutionHelp: "Off by default. When on, your profile shows your institution.",
    errors: {
      displayNameLength: "Display name must be 1 to 80 characters.",
      reservedName: "Display names can't include \"admin\", \"techhub\", \"exposition\", \"moderator\" or a tick mark.",
      handleFormat: "Handles are 3 to 30 characters: lowercase letters, numbers and _.",
      reservedHandle: "That handle is reserved. Please pick another.",
      handleTaken: "That handle is taken. Please pick another.",
      handleRateLimited: "You can change your handle once every 30 days.",
      bioTooLong: "Bio can be at most 160 characters.",
      organisationTooLong: "Organisation can be at most 80 characters.",
      linkedin: "Use your LinkedIn profile link: https://www.linkedin.com/in/…",
      github: "Use your GitHub profile link: https://github.com/…",
      website: "Use a full https:// link.",
      tooManyInterests: "Pick at most 13 interests.",
      ageRequired: "Please confirm you're 16 or older to use Techhub.",
      institutionRequestLength: "Type the institution's name (2 to 120 characters).",
      institutionRequestRateLimited: "You can request at most 3 institutions a day. Please try again tomorrow.",
      invalid: "Please check this field.",
    },
  },
  onboarding: {
    title: "Welcome to Techhub",
    intro: "A few optional details. You can change them any time in your profile.",
    ageConfirm: "I'm 16 or older",
    ageHelp: "Required. Techhub accounts are for people aged 16 and over, as set out in our terms.",
    continue: "Continue",
    skip: "Skip for now",
    skipHelp: "Skip saves only your age confirmation.",
  },
  errors: {
    authRequired: "Authentication required.",
    invalidInput: "Invalid input.",
    notApproved: "This event is not currently approved.",
    forbidden: "You do not have permission to perform this action.",
    rateLimited: "You have submitted too many events recently. Please try again later.",
    notFound: "The requested record was not found.",
    generic: "Something went wrong. Please try again.",
    turnstileFailed: "We couldn't verify you're not a robot. Please try again.",
    notCancellable: "This event can no longer be cancelled.",
    // FR-SUB-11, FR-SUB-12 (#32): ownership transfer.
    handleNotFound: "No user with that handle was found.",
    transferAlreadyOpen: "A transfer is already open for this item.",
    transferExpired: "This transfer has expired.",
    transferNotOpen: "This transfer is no longer open.",
    invalidRecipient: "You can't transfer an item to its current owner or to yourself.",
    reasonRequired: "A reason of at least 3 characters is required.",
    // FR-PAGE-2 (#31): page creation.
    reservedHandle: "That handle is reserved. Please pick another.",
    handleTaken: "That handle is taken. Please pick another.",
  },
  // FR-CMT-1..11: comments and the comment-report/hide/moderation flows.
  // FR-CMT-3: relative comment times (absolute SLT time on hover).
  relativeTime: {
    justNow: "just now",
    minutes: (n: number) => `${n}m ago`,
    hours: (n: number) => `${n}h ago`,
    days: (n: number) => `${n}d ago`,
    months: (n: number) => `${n}mo ago`,
    years: (n: number) => `${n}y ago`,
  },
  comments: {
    sectionHeading: "Comments",
    deletedUser: "Deleted user",
    deletedBody: "Comment deleted",
    hiddenBody: "Comment hidden by moderator",
    organiserBadge: "Organiser",
    adminBadge: "Admin",
    composerPlaceholder: "Add a comment…",
    replyPlaceholder: "Write a reply…",
    post: "Post",
    posting: "Posting…",
    reply: "Reply",
    cancel: "Cancel",
    delete: "Delete",
    report: "Report",
    hide: "Hide",
    unhide: "Unhide",
    loginToCommentPrompt: "Log in to comment",
    loginPromptBefore: "Log in to see all",
    loginPromptAfter: "comments",
    rateLimited: "You're commenting too fast. Try again in a bit.",
    closed: "Comments are closed for this event.",
    reasons: {
      spam: "Spam",
      harassment: "Harassment",
      misinformation: "Misinformation",
      other: "Other",
    },
    noteLabel: "Details (required for \"Other\")",
    notePlaceholder: "Tell us more…",
    reportSubmitted: "Thanks, we'll take a look.",
    alreadyReported: "You've already reported this comment.",
  },
  // FR-INST-1, FR-ADM-10: admin-managed institutions list, and merging/requesting one.
  institutions: {
    requestSubmitted: "Thanks, we'll review your request.",
    homeFeedHeading: "From your institution",
    kindUniversity: "University",
    kindInstitute: "Institute",
    kindOther: "Other",
    errors: {
      invalid: "Please check this field.",
      slugFormat: "Slugs are lowercase letters, numbers and hyphens, up to 80 characters.",
      slugTaken: "That slug is already in use.",
      nameLength: "Name must be 2 to 120 characters.",
      shortNameTooLong: "Short name can be at most 20 characters.",
      website: "Use a full https:// link, up to 300 characters.",
      cannotMergeSame: "An institution can't be merged into itself.",
      requestNotOpen: "This request has already been resolved.",
      rateLimited: "You can only submit a few institution requests per day. Please try again tomorrow.",
    },
  },
  // FR-ADM-1..7, FR-ADM-9: the admin approval queue.
  admin: {
    navTitle: "Admin",
    eventsTab: "Events",
    pagesTab: "Pages",
    emptyEvents: "No events are waiting for review.",
    emptyPages: "No pages are waiting for review.",
    resubmissionBadge: "Edited after approval",
    duplicateBadge: "Possible duplicate",
    checklistTitle: "Review checklist",
    checklist: [
      "Host page is a legitimate, recognisable organiser",
      "Claimed host institution is plausible",
      "People and sponsor claims look genuine",
      "Registration link domain matches the host",
      "Cover image is relevant and not misleading",
      "No suspicious links in the description",
      "Summary reads like original, organiser-written content, not pasted from elsewhere",
    ],
    submitterNoteLabel: "Note to admins",
    approve: "Approve",
    editEvent: "Edit",
    reject: "Reject",
    reasonLabel: "Reason",
    reasonRequired: "A reason is required to reject.",
    merge: "Merge",
    mergeInto: "Merge into",
    linkInstitution: "Link institution",
    noInstitution: "No institution",
    auditTab: "Audit log",
    unreviewedTab: "Published without review",
    taxonomyTab: "Taxonomy",
    reportsTab: "Reports",
    institutionsTab: "Institutions",
    newEventTab: "New event",
    // FR-ADM-4 (#108): create any event, auto-approved, and edit any event by slug.
    newEventHeading: "Create an event",
    editBySlugLabel: "Edit an event",
    editBySlugHelp: "Paste the event's slug, from its page URL (techhub.exposition.lk/e/<slug>).",
    editBySlugButton: "Edit",
    editBySlugPlaceholder: "e.g. ai-meetup-2026-12-20",
    // FR-SUB-12 (#32): assisted transfer when the owner is unreachable.
    assistedTransferHeading: "Assisted transfer",
    assistedTransferHelp:
      "For when the owner is unreachable (graduated, left the club, lost the account). Requires a reason noted from evidence (e.g. a request from the club's official email or social account, or the institution).",
    transferTargetTypeLabel: "Type",
    transferTargetEventLabel: "Event slug",
    transferTargetPageLabel: "Page handle",
    transferToHandleLabel: "New owner's handle",
    transferReasonLabel: "Reason (evidence)",
    assistedTransferSubmit: "Transfer",
    assistedTransferDone: "Transferred.",
    institutionRequestsHeading: "Institution requests",
    institutionsHeading: "Institutions",
    emptyInstitutionRequests: "No open institution requests.",
    requestedBy: "Requested by",
    acceptAction: "Accept",
    declineAction: "Decline",
    shortName: "Short name",
    kind: "Kind",
    city: "City",
    website: "Website",
    cancel: "Cancel",
    edit: "Edit",
    selectInstitution: "Select an institution",
    commentOn: "Comment on",
    unhideAction: "Unhide",
    emptyAuditLog: "No activity yet.",
    emptyUnreviewed: "Nothing published without review in the last 14 days.",
    emptyReports: "No open reports.",
    reportedBy: "Reported by",
    highPriorityBadge: "High priority",
    resolveAction: "Mark actioned",
    dismissAction: "Dismiss",
    unpublishAndResolve: "Unpublish and mark actioned",
    unpublishReasonRequired: "A reason of at least 3 characters is required; the owner sees it.",
    resolvedConfirm: "Resolved.",
    verifiedBadge: "Verified / trusted",
    sendToReview: "Send to review",
    unpublish: "Unpublish",
    revert: "Revert",
    revertedConfirm: "Reverted to the previous values.",
    showEmail: "Show submitter email",
    nothingToRevert: "There is nothing to revert for this change.",
    cities: "Cities",
    subtypes: "Subtypes",
    topics: "Topics",
    landingCopy: "Landing page copy",
    name: "Name",
    slug: "Slug",
    add: "Add",
    delete: "Delete",
    save: "Save",
    district: "District",
    eventType: "Event type",
    facet: "Facet",
    key: "Key",
    introMarkdown: "Intro (Markdown)",
    submittedBy: "Submitted by",
    hostPage: "Host page",
    claimedInstitution: "Claimed institution",
    registrationDomain: "Registration domain",
    description: "Description",
    tags: "Tags",
    price: "Price",
    priceFree: "Free",
    capacity: "Capacity",
    onlineLink: "Online link",
    photoAlbumLink: "Photo album link",
    typeDetails: "Type details",
    whatChanged: "What changed",
    adminNoteLabel: "Admin note (not shown to the submitter)",
    saveNote: "Save note",
    loadingAdminNote: "Loading…",
    owner: "Owner",
    auditWhen: "When",
    auditActor: "Actor",
    auditAction: "Action",
    auditTarget: "Target",
    auditReason: "Reason",
    auditSystemActor: "system",
    // Stored as the unpublish reason and shown to the event's owner (FR-VER-6).
    sentToReviewReason: "An admin sent this event back for review.",
    unpublishedReason: "An admin unpublished this event.",
    removedForAbuseReason: "An admin removed this event for breaking the community guidelines.",
    removeForAbuse: "Remove for abuse",
    removeForAbuseConfirm:
      "Remove this event for abuse? It goes back to pending and its link answers \"gone\" until it is approved again.",
  },
  // FR-LEGAL-1, FR-LEGAL-2, NFR-PRIV-4: legal pages. Draft text against the SRS and Sri Lanka
  // PDPA No. 9 of 2022; the lead reviews the actual wording before launch (see
  // docs/setup-accounts.md "Pending").
  legal: {
    contactEmail: "privacy@exposition.lk",
    footerPrivacy: "Privacy policy",
    footerTerms: "Terms of use",
    footerGuidelines: "Community guidelines",
    closeDialog: "Close",
    footerContact: "Contact",
    footerCopyright: "Techhub by Exposition",
    privacyTitle: "Privacy policy",
    privacyMd: `_Last updated: December 2026._

Techhub ("we", "us") is operated by Exposition. This policy explains what personal data we
collect, why, and the rights you have over it under Sri Lanka's Personal Data Protection Act,
No. 9 of 2022 ("the PDPA").

## Data we collect

Each item says what it is for and who can see it.

- **Name, email address and profile photo** from Google or LinkedIn when you log in: to create
  your account and sign you in. Your name and photo are shown on your profile. Your email is
  never shown on your profile or to other users; only our admins can look it up, when they need
  to contact you about an event you submitted.
- **Handle and display name**: your profile address and name. Public.
- **Role, bio, organisation and links** (optional): so people know who they're talking to.
  Public, on your profile.
- **City and interests** (optional): city lets us show you events near you; interests power the
  "For you" filter. Only you can see them.
- **Institution** (optional): we use this to show you events hosted by your institution. It isn't
  shown on your profile unless you turn on "Show my institution".
- **Interested and Going reactions**: to keep your list and show totals on each event. Others see
  counts only. Your upcoming Going events appear on your profile only if you turn on "Show events
  I'm going to".
- **Confirmation that you're 16 or older**: our minimum age for accounts (see the terms). Not
  shown to anyone.
- **Events, comments and page listings** you create: to publish them. Public once approved.
- **Reports** you make: to moderate content. Only you and our admins.
- **A sign-in session cookie**: to keep you signed in.

We don't ask for your phone number or birthday. We set no analytics, advertising or third-party
tracking cookies, and load no third-party tracking or ad scripts. Our admins can see the actions
taken on content (who approved, edited or reported what) in an audit log.

## Why we use it

To operate the directory (showing events, letting you submit and manage them), to moderate
content (reviewing submissions and reports), and to keep accounts secure. We do not sell personal
data, and we do not use it for advertising. We don't send you emails today; if we start, we'll
update this policy first.

## Where it is stored

Our database and file storage (Supabase) run in the Mumbai (India) region. Our web servers and
bot protection (Cloudflare) run on a global edge network. Encrypted database backups are kept as
GitHub Actions artifacts. Sign-in is handled by Google or LinkedIn under their own privacy
policies. These providers process data on our instructions, which means your data is processed
outside Sri Lanka.

## How long we keep it

- Your account data: while your account is active. You can delete your account at any time from
  your profile. That removes your profile, private profile fields, institution requests,
  reactions and follows. Your comments stay with the author shown as "Deleted user", and events
  you submitted stay published without your name attached.
- Rejected event submissions: 90 days.
- Institution requests: 90 days after we accept or decline them.
- The audit log of admin and moderation actions: at least 1 year.
- Encrypted backups: 35 days, so deleted data can remain in a backup until it expires.

## Your rights

Under the PDPA you can ask us to access, correct, or erase your personal data, or object to how
it is processed. Most of this is self-service: edit your profile or delete your account directly.
For anything else - including removal requests from someone named in an event's People section
who isn't a Techhub user themselves - contact us (below).

## Changes

We'll update this page if what we collect or why changes, and keep the "last updated" date
current.

## Contact

For privacy questions, data requests, or to report a problem: **privacy@exposition.lk**.`,
    termsTitle: "Terms of use",
    termsMd: `_Last updated: December 2026._

By using Techhub you agree to these terms.

## Who can use Techhub

Anyone can browse Techhub without an account. To create an account you must be 16 or older; you
confirm this when you set up your account. If we learn that an account belongs to someone under
16, we'll close it.

## What Techhub is

Techhub is a directory of tech events in Sri Lanka. Anyone can browse it; a logged-in account
lets you submit events, comment, and manage your own listings.

## Your content

You're responsible for what you submit. Event listings must be genuine, accurate, and for an
event you're actually organising or authorised to list. Don't submit scams, spam, duplicate
listings, or misleading registration links. We may edit, reject, unpublish, or remove content
that violates these terms or our community guidelines, and may suspend or close accounts that
abuse the platform.

## Moderation and reports

We review submissions and act on reports at our discretion. A report does not automatically
unpublish anything; our team reviews it first.

## No warranty

Techhub is provided "as is". We don't guarantee that any listed event will happen, that
information submitted by organisers is accurate, or that the service will be uninterrupted. We
are not a party to any event you register for and are not responsible for what happens there.

## Liability

To the extent permitted by law, Exposition is not liable for indirect or consequential losses
arising from your use of Techhub.

## Governing law

These terms are governed by the laws of Sri Lanka.

## Changes

We may update these terms; continued use after a change means you accept the update.

## Contact

**privacy@exposition.lk**.`,
    guidelinesTitle: "Community guidelines",
    guidelinesMd: `We want Techhub to stay a trustworthy, useful directory. A few rules:

## Submitting events

- List only events that are real, happening, and that you're organising or authorised to list.
- Give accurate dates, venue, and registration details - don't use a misleading registration
  link, and don't list the same event twice.
- Cover images and descriptions should represent the event honestly.

## Comments

- Be respectful. No harassment, hate speech, or spam.
- Don't post scam or suspicious links.

## If something looks wrong

Use **Report this event** on any live event page, or report a comment, if you spot a scam,
wrong information, spam, a duplicate listing, or anything else that breaks these guidelines.
Our admins review every report.

## Enforcement

Depending on severity, we may edit or reject a submission, unpublish an event, hide a comment, or
suspend an account. Repeated or serious violations can lead to a permanent account suspension.`,
    contactTitle: "Contact",
    contactIntro:
      "For privacy requests, takedown requests, page ownership claims, or anything a report on the site doesn't cover, email us directly.",
  },
  // FR-SEO-8, FR-SEO-9, FR-SEO-12, FR-SEO-13: landing pages and internal links.
  landing: {
    breadcrumbHome: "Home",
    eventsRoot: "Events",
    online: "Online events",
    h1: {
      type: (type: string) => type,
      typeSubtype: (subtype: string, type: string) => `${subtype} · ${type}`,
      city: (city: string) => `Tech events in ${city}`,
      online: "Online tech events",
      typeCity: (type: string, city: string) => `${type} in ${city}`,
      topic: (topic: string) => `${topic} events`,
      institution: (name: string) => `Tech events at ${name}`,
      month: (month: string) => `Tech events in ${month}`,
      typeCityMonth: (type: string, city: string, month: string) => `${type} in ${city}, ${month}`,
    },
    breadcrumbCity: (city: string) => `Events in ${city}`,
    // Templated intro with live facts (FR-SEO-9). `subject` is the plain-language label of the list.
    introCounts: (subject: string, upcoming: number, past: number) =>
      upcoming > 0
        ? `${upcoming} upcoming ${subject} in Sri Lanka${past > 0 ? `, and ${past} more in the past year` : ""}.`
        : past > 0
          ? `No upcoming ${subject} are listed right now; ${past} took place in the past year.`
          : `No ${subject} are listed yet.`,
    introNext: (title: string, date: string) => `Next up: ${title} on ${date}.`,
    introHosts: (hosts: string) => `Hosted by ${hosts}.`,
    introTopics: (topics: string) => `Popular topics: ${topics}.`,
    subjectAll: "tech events",
    upcomingHeading: "Upcoming events",
    pastHeading: "Recent past events",
    noUpcoming: "No upcoming events right now.",
    noPast: "No events in the past year.",
    relatedHeading: "Related pages",
    previousMonth: "Previous month",
    nextMonth: "Next month",
    sameTypeOtherCities: (type: string) => `${type} in other cities`,
    moreSubtypes: (type: string) => `More ${type}`,
    browseHeading: "Browse events",
    browseTypes: "By type",
    browseCities: "By city",
    browseTopics: "By topic",
    facetsHeading: "More events like this",
    joinList: (items: string[]) =>
      items.length <= 1
        ? (items[0] ?? "")
        : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`,
  },
} as const;
