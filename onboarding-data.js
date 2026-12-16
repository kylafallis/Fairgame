/* ================================================================
   FairGame - onboarding-data.js
   The onboarding quiz (questions) and the plan builder (answers ->
   a dated timeline of steps, each with the resources that help).

   Used by onboarding.html (the quiz) and plan-view.js (the "My Plan"
   tab in the teacher, student and club leader portals). No network,
   no DOM: everything here is data and pure functions on window.FG_PLAN.

   Three quizzes: teacher, student, ambassador (student club leader).
   Every "struggle" a person picks adds steps to their plan with a
   "because you said ..." note, so the plan reads as an answer to
   exactly what they told us.
   ================================================================ */

(function () {
'use strict';

/* ── Resources ─────────────────────────────────────────────────── */
const F = '/files/';
const R = {
  // Program guides and pages
  setupGuide:     ['Complete School Setup Guide', F + 'guides/fairgame-complete-school-setup-guide.pdf'],
  setupPage:      ['School fair setup guide (web)', '/setupguide'],
  startHere:      ['Start Here: how FairGame works', '/starthere'],
  researchPage:   ['Student research guide (web)', '/researchguide'],
  researchRef:    ['Student Research Guide - Reference', F + 'guides/fairgame-student-research-guide-reference.pdf'],
  researchBook:   ['Student Research Guide - Workbook', F + 'guides/fairgame-student-research-guide-workbook.pdf'],
  stateRes:       ['Your state\'s fairs and pathways', '/stateresources'],
  templates:      ['Every FairGame template', '/templates'],
  judgeMap:       ['Volunteer judge map', '/judgemap'],
  volunteerPage:  ['Volunteer and judge sign-up page', '/volunteer'],
  mentorReq:      ['Ask for a STEM mentor', '/mentor-request'],
  stories:        ['Student success stories', '/successstories'],
  isefRules:      ['ISEF international rules and forms (Society for Science)', 'https://www.societyforscience.org/isef/international-rules/'],
  topicWizard:    ['Science Buddies Topic Selection Wizard', 'https://www.sciencebuddies.org/science-fair-projects/topic-selection-wizard'],
  donorsChoose:   ['DonorsChoose classroom funding', 'https://www.donorschoose.org/teachers'],
  // Students
  brainstorm:     ['Topic Brainstorming Worksheet', F + 'students/fairgame-topic-brainstorming-worksheet.pdf'],
  ideaInventory:  ['Project Idea Inventory', F + 'students/fairgame-project-idea-inventory.pdf'],
  expMenu:        ['Experiment Menu (grades 5-6)', F + 'students/fairgame-experiment-menu-grades-5-to-6.pdf'],
  hypothesis:     ['Hypothesis Worksheet', F + 'students/fairgame-hypothesis-worksheet.pdf'],
  designPlanner:  ['Experimental Design Planner', F + 'students/fairgame-experimental-design-planner.pdf'],
  safetyCheck:    ['Safety Check and Risk Assessment', F + 'students/fairgame-safety-check-and-risk-assessment.pdf'],
  labNotebook:    ['Lab Notebook Template', F + 'students/fairgame-lab-notebook-template.pdf'],
  journal:        ['Science Journal Template', F + 'students/fairgame-science-journal-template.pdf'],
  dataSheets:     ['Data Collection Sheets', F + 'students/fairgame-data-collection-sheets.xlsx'],
  photoLog:       ['Photo Documentation Log', F + 'students/fairgame-photo-documentation-log.pdf'],
  shopping:       ['Materials Shopping List', F + 'students/fairgame-materials-shopping-list.pdf'],
  budgetStudent:  ['Project Budget Planner', F + 'students/fairgame-project-budget-planner.pdf'],
  litLog:         ['Literature Search Log', F + 'students/fairgame-literature-search-log.pdf'],
  sourceSheet:    ['Source Summary Sheet', F + 'students/fairgame-source-summary-sheet.pdf'],
  notes:          ['Research Notes Template', F + 'students/fairgame-research-notes-template.docx'],
  citations:      ['Citation Quick Guide', F + 'students/fairgame-citation-quick-guide.pdf'],
  bibliography:   ['Bibliography Template', F + 'students/fairgame-bibliography-template.docx'],
  graphs:         ['Graph and Chart Templates', F + 'students/fairgame-graph-and-chart-templates.xlsx'],
  statsTree:      ['Statistics Decision Tree', F + 'students/fairgame-statistics-decision-tree.pdf'],
  formulas:       ['Spreadsheet Formula Quick Reference', F + 'students/fairgame-spreadsheet-formula-quick-reference.pdf'],
  abstract:       ['Abstract Writing Template', F + 'students/fairgame-abstract-writing-template.pdf'],
  paper:          ['Research Paper Template', F + 'students/fairgame-research-paper-template.docx'],
  thanks:         ['Acknowledgments and Thank-You List', F + 'students/fairgame-acknowledgments-and-thank-you-list.pdf'],
  boardCheck:     ['Display Board Checklist', F + 'students/fairgame-display-board-checklist.pdf'],
  boardTemplate:  ['Display Board Template', F + 'students/fairgame-display-board-template.pptx'],
  trifold:        ['Cuttable Trifold Layout Templates', F + 'students/fairgame-trifold-layout-templates-cuttable.pdf'],
  practice:       ['Presentation Practice Script', F + 'students/fairgame-presentation-practice-script.pdf'],
  flashcards:     ['Anticipated Judge Q&A Flashcards', F + 'students/fairgame-anticipated-qa-flashcards.pdf'],
  peerReview:     ['Peer Review Form', F + 'students/fairgame-peer-review-form.pdf'],
  selfRubric:     ['Self-Assessment Rubric', F + 'students/fairgame-self-assessment-rubric.pdf'],
  setback:        ['Setbacks and Lessons Learned', F + 'students/fairgame-setback-and-lessons-learned.pdf'],
  calendars:      ['8- and 12-Week Project Calendars', F + 'students/fairgame-project-calendars-8-and-12-week.xlsx'],
  studentTimeline:['Student Project Timeline Checklist', F + 'students/fairgame-student-project-timeline-checklist.xlsx'],
  // Teachers
  handbook:       ['Teacher Handbook', F + 'teachers/fairgame-teacher-handbook.pdf'],
  implGuide:      ['Teacher Implementation Guide', F + 'teachers/fairgame-teacher-implementation-guide.pdf'],
  curr56:         ['Curriculum Module, grades 5-6', F + 'teachers/fairgame-curriculum-module-grades-5-to-6.pdf'],
  curr7:          ['Curriculum Module, grade 7', F + 'teachers/fairgame-curriculum-module-grade-7.pdf'],
  curr8:          ['Curriculum Module, grade 8', F + 'teachers/fairgame-curriculum-module-grade-8.pdf'],
  currAll:        ['Full Curriculum, grades 5-8', F + 'FairGame_Curriculum_Gr5-8.pdf'],
  differentiation:['Differentiation and Support Guide', F + 'teachers/fairgame-differentiation-and-support-guide.pdf'],
  lessonPlans:    ['Lesson Plan Templates', F + 'teachers/fairgame-lesson-plan-templates.docx'],
  supplies:       ['Required Materials and Supplies List', F + 'teachers/fairgame-required-materials-and-supplies-list.pdf'],
  rubric1:        ['Rubric 1: Project Proposal', F + 'teachers/fairgame-rubric-1-project-proposal.pdf'],
  rubric2:        ['Rubric 2: Progress Check', F + 'teachers/fairgame-rubric-2-progress-check.pdf'],
  rubric3:        ['Rubric 3: Final Project', F + 'teachers/fairgame-rubric-3-final-project.pdf'],
  rubric4:        ['Rubric 4: Presentation', F + 'teachers/fairgame-rubric-4-presentation.pdf'],
  standards:      ['Standards Alignment Map', F + 'teachers/fairgame-standards-alignment-map.pdf'],
  milestones:     ['Milestone Tracking Sheet', F + 'teachers/fairgame-grade-8-milestone-tracking-sheet.xlsx'],
  // Classroom
  kickoff56:      ['Classroom Kickoff Deck, grades 5-6', F + 'classroom/fairgame-classroom-kickoff-deck-grades-5-to-6.pptx'],
  kickoff78:      ['Classroom Kickoff Deck, grades 7-8', F + 'classroom/fairgame-classroom-kickoff-deck-grades-7-to-8.pptx'],
  survey56:       ['Topic Interest Survey, grades 5-6', F + 'classroom/fairgame-topic-interest-survey-grades-5-to-6.docx'],
  survey78:       ['Topic Interest Survey, grades 7-8', F + 'classroom/fairgame-topic-interest-survey-grades-7-to-8.docx'],
  proposal56:     ['Project Proposal Form, grades 5-6', F + 'classroom/fairgame-project-proposal-form-grades-5-to-6.docx'],
  proposal78:     ['Project Proposal Form, grades 7-8', F + 'classroom/fairgame-project-proposal-form-grades-7-to-8.docx'],
  methodPoster:   ['Scientific Method Poster', F + 'classroom/fairgame-scientific-method-poster-letter.pptx'],
  variablesChart: ['Variables Anchor Chart', F + 'classroom/fairgame-variables-anchor-chart-letter.pptx'],
  safetyPoster:   ['Lab Safety Poster', F + 'classroom/fairgame-lab-safety-poster-letter.pptx'],
  familyNight:    ['Family Science Night Kit', F + 'classroom/fairgame-family-science-night-kit.docx'],
  groupAgreement: ['Group Project Agreement', F + 'classroom/fairgame-group-project-agreement.docx'],
  exitTickets:    ['Exit Ticket Set', F + 'classroom/fairgame-exit-ticket-set.docx'],
  progressTracker:['Visual Classroom Progress Tracker', F + 'classroom/fairgame-visual-classroom-progress-tracker.xlsx'],
  wonderWall:     ['Wonder Wall', F + 'classroom/fairgame-wonder-wall-letter.pptx'],
  bulletin:       ['Bulletin Board Kit', F + 'classroom/fairgame-bulletin-board-kit.pptx'],
  vocab56:        ['Vocabulary Word Wall Cards, grades 5-6', F + 'classroom/fairgame-vocabulary-word-wall-cards-grades-5-to-6.pptx'],
  vocab78:        ['Vocabulary Word Wall Cards, grades 7-8', F + 'classroom/fairgame-vocabulary-word-wall-cards-grades-7-to-8.pptx'],
  subFolder:      ['Substitute Teacher Folder', F + 'classroom/fairgame-substitute-teacher-folder.docx'],
  // Coordinators
  timeline12:     ['12-Month Fair Timeline Checklist', F + 'coordinators/fairgame-12-month-fair-timeline-checklist.xlsx'],
  adminProposal:  ['Administrator Proposal Template', F + 'coordinators/fairgame-administrator-proposal-template.docx'],
  committee:      ['Committee Job Descriptions', F + 'coordinators/fairgame-committee-job-descriptions.docx'],
  dayOf:          ['Day-of-Event Checklist', F + 'coordinators/fairgame-day-of-event-checklist.pdf'],
  signage:        ['Directional Signage', F + 'coordinators/fairgame-directional-signage.pptx'],
  welcomeSign:    ['Welcome Sign', F + 'coordinators/fairgame-welcome-sign.pptx'],
  nameTags:       ['Name Tags', F + 'coordinators/fairgame-name-tags.pptx'],
  tableTents:     ['Table Tent Cards', F + 'coordinators/fairgame-table-tent-cards.pptx'],
  judgeInvite:    ['Judge Invitation Email Template', F + 'coordinators/fairgame-judge-invitation-email-template.docx'],
  parentLetter:   ['Parent Letter and Permission Slip', F + 'coordinators/fairgame-parent-letter-permission-slip.docx'],
  survey:         ['Post-Event Survey Template', F + 'coordinators/fairgame-post-event-survey-template.docx'],
  schoolBudget:   ['School Fair Budget Template', F + 'coordinators/fairgame-school-budget-template.xlsx'],
  sponsorLetter:  ['Sponsorship Request Letter Template', F + 'coordinators/fairgame-sponsorship-request-letter-template.docx'],
  donorCard:      ['Donor Thank-You Card', F + 'coordinators/fairgame-donor-thank-you-card.docx'],
  certStudent:    ['Student Participation Certificate', F + 'coordinators/fairgame-certificate-student-participation.docx'],
  certJudge:      ['Judge Certificate', F + 'coordinators/fairgame-certificate-judge.docx'],
  certVolunteer:  ['Volunteer Thank-You Certificate', F + 'coordinators/fairgame-certificate-volunteer-thank-you.docx'],
  certPartner:    ['Partner Recognition Certificate', F + 'coordinators/fairgame-certificate-partner-recognition.docx'],
  certMerge:      ['Certificate Mail Merge Instructions', F + 'coordinators/fairgame-certificate-mail-merge-instructions.docx'],
  certNames:      ['Certificate Name Lists', F + 'coordinators/fairgame-certificate-name-lists.xlsx'],
  volunteerForms: ['Printable Volunteer Intake Forms', F + 'volunteers/fairgame-printable-volunteer-intake-forms.docx'],
  onePagerSchools:['FairGame one-pager for schools', F + 'about/fairgame-one-pager-schools.pptx'],
  onePagerDonors: ['FairGame one-pager for donors', F + 'about/fairgame-one-pager-donors.pptx'],
  onePagerIndustry:['FairGame one-pager for industry partners', F + 'about/fairgame-one-pager-industry-partners.pptx'],
  // Judges
  judgeRubric:    ['Judging Rubric', F + 'judges/fairgame-judging-rubric.pdf'],
  judgeCards:     ['Judging Cards', F + 'judges/fairgame-judging-cards.pdf'],
  judgeWelcome:   ['Judge Welcome Guide', F + 'judges/fairgame-judge-welcome-guide.pdf'],
  judgeQuestions: ['Judge Sample Questions', F + 'judges/fairgame-judge-sample-questions.pdf'],
  judgeFaq:       ['Judge FAQ', F + 'judges/fairgame-judge-faq.pdf'],
  judgeConduct:   ['Judge Code of Conduct', F + 'judges/fairgame-judge-code-of-conduct.pdf'],
  scoreCards:     ['2026 Judging Score Cards', F + 'judges/2026-Judging-Score-Cards-Horizontal-layout.pdf'],
  // Club leaders
  ambOnePager:    ['Student Ambassador Program One-Pager', F + 'ambassadors/fairgame-student-ambassador-program-one-pager.pptx'],
  pitchDeck:      ['"Tell Your School" Student Pitch Deck', F + 'ambassadors/fairgame-tell-your-school-student-pitch-deck.pptx'],
  outreachEmail:  ['Student-to-Student Outreach Email', F + 'ambassadors/fairgame-student-to-student-outreach-email.docx'],
  bringFriend:    ['Bring-a-Friend Referral Program', F + 'ambassadors/fairgame-bring-a-friend-referral-program.docx'],
  coldEmail:      ['Cold Email to Researchers', F + 'ambassadors/fairgame-cold-email-to-researchers.docx'],
  mentorThanks:   ['Mentor Thank-You Templates', F + 'ambassadors/fairgame-mentor-thank-you-templates.docx'],
  conversation:   ['Networking Conversation Starters', F + 'ambassadors/fairgame-networking-conversation-starters.docx'],
  linkedin:       ['LinkedIn Starter Kit', F + 'ambassadors/fairgame-linkedin-starter-kit.docx'],
  collegeStory:   ['College Admissions Story Guide', F + 'ambassadors/fairgame-college-admissions-story-guide.docx'],
};

/* ── Shared answer choices ─────────────────────────────────────── */
const GRADES = [['0', 'Kindergarten'], ['1', '1st'], ['2', '2nd'], ['3', '3rd'], ['4', '4th'], ['5', '5th'], ['6', '6th'], ['7', '7th'], ['8', '8th'], ['9', '9th'], ['10', '10th'], ['11', '11th'], ['12', '12th']];
const DATE_KNOWN = [['exact', 'Yes, I know the exact date'], ['month', 'I know roughly which month'], ['none', 'No idea yet']];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'].map((m, i) => [String(i + 1), m]);

/* Question kinds: single, multi, chips (multi, grouped struggles), date,
   month, place (state + county), text. `show(a)` hides a question until
   an earlier answer makes it relevant. */
const QUIZ = {
  teacher: {
    title: 'Let\'s build your science fair plan',
    intro: 'Tell us about you, your school and everything that feels hard right now. Pick as many as you like - every answer adds a step, with the exact templates for it, to a dated plan made just for you. It takes about 5 minutes and you can change it any time.',
    steps: [
      { title: 'About you', questions: [
        { id: 'position', type: 'single', label: 'What best describes you?', options: [['classroom', 'Classroom science teacher'], ['stem', 'STEM / science coordinator'], ['gifted', 'Gifted or enrichment teacher'], ['admin', 'Principal or administrator'], ['librarian', 'Librarian or media specialist'], ['club', 'After-school club advisor'], ['homeschool', 'Homeschool parent or co-op leader'], ['parent', 'Parent volunteer or PTA'], ['other', 'Something else']] },
        { id: 'grades', type: 'multi', label: 'Which grades will take part?', hint: 'Pick all that apply.', options: GRADES },
        { id: 'school_type', type: 'single', label: 'What kind of school?', options: [['public', 'Public'], ['charter', 'Charter'], ['private', 'Private or parochial'], ['homeschool', 'Homeschool or co-op'], ['other', 'Other']] },
        { id: 'size', type: 'single', label: 'About how many students might do a project?', options: [['lt25', 'Fewer than 25'], ['25-75', '25 to 75'], ['75-200', '75 to 200'], ['gt200', 'More than 200'], ['unsure', 'Not sure yet']] },
        { id: 'experience', type: 'single', label: 'Have you run a science fair before?', options: [['never', 'Never - this is my first'], ['helped', 'I have helped with one'], ['once', 'I ran one once'], ['many', 'I run one every year'], ['restart', 'Our fair stopped and I want to restart it']] },
      ] },
      { title: 'Your fair', questions: [
        { id: 'place', type: 'place', label: 'Where is your school?', hint: 'So we can show the fairs and grade rules for your area.' },
        { id: 'date_known', type: 'single', label: 'Do you know when your fair will be?', options: DATE_KNOWN },
        { id: 'fair_date', type: 'date', label: 'Fair date', show: a => a.date_known === 'exact' },
        { id: 'fair_month', type: 'month', label: 'Roughly which month?', options: MONTHS, show: a => a.date_known === 'month' },
        { id: 'fair_kind', type: 'single', label: 'What kind of fair is it?', options: [['school', 'Just our school'], ['feeder', 'A school fair that sends winners to a regional or district fair'], ['multi', 'Several schools together'], ['class', 'A classroom project, not a full fair'], ['unsure', 'Not sure yet']] },
        { id: 'format', type: 'single', label: 'In person or online?', options: [['in_person', 'In person'], ['virtual', 'Online'], ['hybrid', 'Both'], ['unsure', 'Not sure']] },
        { id: 'hours', type: 'single', label: 'How much time can you give each week?', options: [['lt1', 'Less than an hour'], ['1-3', '1 to 3 hours'], ['3-6', '3 to 6 hours'], ['gt6', 'More than 6 hours']] },
      ] },
      { title: 'Getting started', questions: [
        { id: 'struggles', type: 'chips', label: 'What is hard right now? Pick everything that applies.', group: 'start' },
      ] },
      { title: 'Students and projects', questions: [
        { id: 'struggles', type: 'chips', label: 'What about your students and their projects?', group: 'students' },
      ] },
      { title: 'Money, judges and the day itself', questions: [
        { id: 'struggles', type: 'chips', label: 'What about funding, people and logistics?', group: 'logistics' },
      ] },
      { title: 'Rules, families and what comes next', questions: [
        { id: 'struggles', type: 'chips', label: 'And the rest?', group: 'rules' },
        { id: 'other', type: 'text', label: 'Anything else you are worried about?', hint: 'Optional. The FairGame team reads these.' },
      ] },
    ],
    struggles: {
      start: [
        ['t_where_start', 'I don\'t know where to start'],
        ['t_what_is_fair', 'I\'m not sure what a science fair involves'],
        ['t_alone', 'I\'m doing this by myself'],
        ['t_admin_buyin', 'I need my principal or district to say yes'],
        ['t_no_time', 'I don\'t have time in my schedule or curriculum'],
        ['t_restart', 'Our fair stopped and I need to restart it'],
        ['t_date_venue', 'I need to pick a date and a place'],
        ['t_timeline', 'I need a month-by-month timeline'],
        ['t_team', 'I need a committee or helpers'],
        ['t_firsttime_confidence', 'I\'m not confident teaching research or engineering'],
      ],
      students: [
        ['t_topic_help', 'My students don\'t know what project to do'],
        ['t_method', 'My students struggle with the scientific method'],
        ['t_eng_design', 'I don\'t know how to teach engineering design projects'],
        ['t_research_skills', 'My students can\'t find or cite good sources'],
        ['t_data', 'My students struggle with data, graphs and analysis'],
        ['t_writing', 'Abstracts and research papers are hard for them'],
        ['t_boards', 'Display boards and presentations'],
        ['t_differentiation', 'I need to support IEP, 504, ELL or advanced students'],
        ['t_motivation', 'Students lose motivation or fall behind'],
        ['t_groups', 'Group projects and team conflicts'],
        ['t_parent_work', 'Parents end up doing the project'],
        ['t_tracking', 'Keeping track of 100+ projects and deadlines'],
        ['t_grading', 'Grading and rubrics'],
        ['t_standards', 'Lining it up with my standards'],
        ['t_mentors', 'Advanced students need an expert mentor'],
      ],
      logistics: [
        ['t_funding', 'I need funding'],
        ['t_supplies', 'Students can\'t afford materials or boards'],
        ['t_sponsors', 'I want local sponsors or businesses involved'],
        ['t_judges', 'I need judges'],
        ['t_judge_training', 'I don\'t know how to brief or train judges'],
        ['t_volunteers', 'I need volunteers for the day'],
        ['t_registration', 'Registration and collecting forms'],
        ['t_dayof', 'Running the day itself'],
        ['t_awards', 'Awards, ribbons and certificates'],
        ['t_virtual', 'Running it online or hybrid'],
        ['t_space', 'Not enough space or tables'],
      ],
      rules: [
        ['t_safety', 'Safety rules and which projects are allowed'],
        ['t_src', 'Projects with people, animals, microbes or chemicals (SRC/IRB forms)'],
        ['t_advance', 'How students qualify for regional, state or ISEF'],
        ['t_deadlines', 'Regional and state registration deadlines'],
        ['t_family', 'Getting families informed and involved'],
        ['t_permission', 'Permission slips and photo releases'],
        ['t_promotion', 'Getting the word out and building excitement'],
        ['t_after', 'What to do after the fair'],
      ],
    },
  },

  student: {
    title: 'Let\'s make your science fair plan',
    intro: 'Answer a few questions and tell us everything that feels confusing or hard. Pick as many as you want - there are no wrong answers. We\'ll turn it into a step-by-step timeline with the exact worksheets and guides for each step.',
    steps: [
      { title: 'About you', questions: [
        { id: 'grade', type: 'single', label: 'What grade are you in?', options: GRADES.slice(3) },
        { id: 'place', type: 'place', label: 'Where is your school?', hint: 'So we can show the fairs you can go to and any grade rules.' },
        { id: 'before', type: 'single', label: 'Have you done a science fair before?', options: [['never', 'Never'], ['once', 'Once'], ['many', 'A few times'], ['advanced', 'Yes, and I went to regional or state']] },
        { id: 'team', type: 'single', label: 'Working alone or with a team?', options: [['solo', 'By myself'], ['team', 'With a partner or team'], ['unsure', 'Not sure yet']] },
        { id: 'required', type: 'single', label: 'Is this for a class?', options: [['required', 'Yes, it\'s required'], ['extra', 'It\'s extra credit'], ['choice', 'No, I chose to do it'], ['unsure', 'Not sure']] },
      ] },
      { title: 'Your fair', questions: [
        { id: 'date_known', type: 'single', label: 'Do you know when your fair is?', options: DATE_KNOWN },
        { id: 'fair_date', type: 'date', label: 'Fair date', show: a => a.date_known === 'exact' },
        { id: 'fair_month', type: 'month', label: 'Roughly which month?', options: MONTHS, show: a => a.date_known === 'month' },
        { id: 'goal', type: 'single', label: 'How far do you want to go?', options: [['school', 'Do well at my school fair'], ['regional', 'Make it to regional or district'], ['state', 'Make it to state'], ['isef', 'Go all the way to ISEF or Broadcom MASTERS'], ['unsure', 'Not sure yet']] },
        { id: 'hours', type: 'single', label: 'How much time can you spend each week?', options: [['lt1', 'Less than an hour'], ['1-3', '1 to 3 hours'], ['3-6', '3 to 6 hours'], ['gt6', 'More than 6 hours']] },
      ] },
      { title: 'What you\'re into', questions: [
        { id: 'interests', type: 'multi', label: 'What do you like? Pick as many as you want.', hint: 'We use this to suggest project ideas.', options: [['animals', 'Animals'], ['plants', 'Plants and gardening'], ['space', 'Space and astronomy'], ['chemistry', 'Chemistry and reactions'], ['coding', 'Computers and coding'], ['ai', 'AI and robots'], ['engineering', 'Building and engineering'], ['medicine', 'Medicine and the human body'], ['environment', 'Environment and climate'], ['food', 'Food and cooking'], ['sports', 'Sports and fitness'], ['psychology', 'How people think and behave'], ['math', 'Math and patterns'], ['music', 'Music and sound'], ['art', 'Art, color and light'], ['weather', 'Weather'], ['energy', 'Energy and electricity'], ['water', 'Water and oceans'], ['games', 'Video games']] },
        { id: 'home', type: 'multi', label: 'What do you have access to?', hint: 'So we only suggest things you can actually do.', options: [['computer', 'A computer'], ['internet', 'Internet at home'], ['phone', 'A phone camera'], ['kitchen', 'A kitchen'], ['outdoor', 'A yard or outdoor space'], ['adult', 'An adult who can help'], ['school_lab', 'My school\'s lab'], ['none', 'Not much of any of these']] },
      ] },
      { title: 'Getting started', questions: [
        { id: 'struggles', type: 'chips', label: 'What feels hard right now? Pick everything that applies.', group: 'start' },
      ] },
      { title: 'Doing the science', questions: [
        { id: 'struggles', type: 'chips', label: 'What about the actual project?', group: 'science' },
      ] },
      { title: 'Money, help and presenting', questions: [
        { id: 'struggles', type: 'chips', label: 'And these?', group: 'support' },
        { id: 'other', type: 'text', label: 'Anything else you\'re worried about?', hint: 'Optional.' },
      ] },
    ],
    struggles: {
      start: [
        ['s_where_start', 'I don\'t know where to start'],
        ['s_no_idea', 'I don\'t know what I want my project to be'],
        ['s_too_many_ideas', 'I have too many ideas and can\'t choose'],
        ['s_idea_too_big', 'My idea might be too big or too hard'],
        ['s_original', 'I want an original idea, not one everyone does'],
        ['s_what_is_fair', 'I don\'t really get what a science fair is'],
        ['s_time', 'I don\'t have much time / I procrastinate'],
        ['s_late', 'My fair is really soon and I\'m behind'],
        ['s_no_school_fair', 'My school doesn\'t have a fair'],
        ['s_nervous', 'I\'m nervous I\'ll do badly'],
      ],
      science: [
        ['s_method', 'I don\'t understand the scientific method'],
        ['s_hypothesis', 'Writing a hypothesis'],
        ['s_variables', 'Variables and controls confuse me'],
        ['s_design', 'Planning the experiment step by step'],
        ['s_engineering', 'I want to build or code something, not test something'],
        ['s_research', 'I don\'t know how to research or find good sources'],
        ['s_citations', 'Citations and bibliographies'],
        ['s_data', 'Collecting and recording data'],
        ['s_graphs', 'Making graphs'],
        ['s_stats', 'Statistics and what my results mean'],
        ['s_failed', 'My experiment didn\'t work'],
        ['s_safety', 'Safety rules and what\'s allowed'],
        ['s_src', 'My project uses people, animals, bacteria or chemicals'],
      ],
      support: [
        ['s_funding', 'I need funding'],
        ['s_materials', 'I can\'t afford materials or a board'],
        ['s_equipment', 'I need lab equipment I don\'t have'],
        ['s_mentor', 'I need a mentor or expert to help'],
        ['s_no_adult', 'I don\'t have an adult who can help at home'],
        ['s_team_conflict', 'My team doesn\'t get along'],
        ['s_writing', 'Writing the abstract or research paper'],
        ['s_board', 'Making the display board'],
        ['s_presenting', 'Talking to judges and presenting'],
        ['s_advance', 'How to get to regional, state or ISEF'],
        ['s_forms', 'Forms, paperwork and deadlines'],
        ['s_club', 'I want to start a science club'],
      ],
    },
  },

  ambassador: {
    title: 'Let\'s build your club plan',
    intro: 'You\'re leading a student science fair club. Tell us about your school and everything that feels hard - for your club and for your own project. Pick as many as you like and we\'ll turn it into a dated plan with the exact templates for each step.',
    steps: [
      { title: 'About you and your club', questions: [
        { id: 'grade', type: 'single', label: 'What grade are you in?', options: GRADES.slice(6) },
        { id: 'place', type: 'place', label: 'Where is your school?' },
        { id: 'club_stage', type: 'single', label: 'Where is your club right now?', options: [['idea', 'Just an idea'], ['approved', 'Approved, no members yet'], ['small', 'A few members'], ['running', 'Up and running'], ['fair', 'We want to run a whole school fair']] },
        { id: 'sponsor', type: 'single', label: 'Do you have a teacher sponsor?', options: [['yes', 'Yes'], ['asking', 'I\'m asking someone'], ['no', 'Not yet']] },
        { id: 'school_fair', type: 'single', label: 'Does your school have a science fair?', options: [['yes', 'Yes'], ['no', 'No'], ['stopped', 'It used to'], ['unsure', 'Not sure']] },
      ] },
      { title: 'Timing', questions: [
        { id: 'date_known', type: 'single', label: 'Do you know when the next fair (or your club\'s big event) is?', options: DATE_KNOWN },
        { id: 'fair_date', type: 'date', label: 'Date', show: a => a.date_known === 'exact' },
        { id: 'fair_month', type: 'month', label: 'Roughly which month?', options: MONTHS, show: a => a.date_known === 'month' },
        { id: 'own_project', type: 'single', label: 'Are you doing your own project too?', options: [['yes', 'Yes'], ['no', 'No, just leading'], ['unsure', 'Maybe']] },
        { id: 'hours', type: 'single', label: 'How much time can you give each week?', options: [['lt1', 'Less than an hour'], ['1-3', '1 to 3 hours'], ['3-6', '3 to 6 hours'], ['gt6', 'More than 6 hours']] },
      ] },
      { title: 'Your club', questions: [
        { id: 'struggles', type: 'chips', label: 'What is hard about leading the club? Pick everything that applies.', group: 'club' },
      ] },
      { title: 'Your own project', questions: [
        { id: 'struggles', type: 'chips', label: 'And for your own project?', group: 'project', show: a => a.own_project !== 'no' },
        { id: 'other', type: 'text', label: 'Anything else?', hint: 'Optional.' },
      ] },
    ],
    struggles: {
      club: [
        ['a_where_start', 'I don\'t know where to start'],
        ['a_sponsor', 'I need a teacher sponsor'],
        ['a_approval', 'I need my school to approve the club'],
        ['a_recruit', 'Getting members to join'],
        ['a_meetings', 'What to do at meetings'],
        ['a_keep', 'Keeping members coming back'],
        ['a_funding', 'We need funding or supplies'],
        ['a_run_fair', 'We want to run a school fair'],
        ['a_judges', 'We need judges or mentors'],
        ['a_parents', 'Getting parents on board'],
        ['a_balance', 'Balancing this with school and everything else'],
        ['a_promotion', 'Getting the word out'],
        ['a_college', 'Showing this on college applications'],
      ],
      project: [
        ['s_no_idea', 'I don\'t know what my project should be'],
        ['s_method', 'The scientific method and experiment design'],
        ['s_research', 'Research and sources'],
        ['s_graphs', 'Data, graphs and statistics'],
        ['s_mentor', 'I need a mentor or expert'],
        ['s_materials', 'I can\'t afford materials'],
        ['s_presenting', 'Presenting to judges'],
        ['s_advance', 'Getting to regional, state or ISEF'],
      ],
    },
  },
};

/* ── Phases ────────────────────────────────────────────────────────
   Each phase owns a slice of the time between today and the fair:
   [start, end] as fractions. 'after' is the weeks after the fair. */
const PHASES = {
  teacher: [
    ['now',       'This week',                      0,    0.04],
    ['setup',     'Set up and get the yes',         0.04, 0.18],
    ['recruit',   'Funding, judges and helpers',    0.18, 0.45],
    ['teach',     'Students: ideas to experiments', 0.12, 0.75],
    ['logistics', 'Logistics and final checks',     0.70, 0.96],
    ['fair',      'Fair day',                       0.96, 1.0],
    ['after',     'After the fair',                 1.0,  1.12],
  ],
  student: [
    ['now',        'This week',                     0,    0.06],
    ['idea',       'Pick your project',             0.04, 0.18],
    ['research',   'Research',                      0.15, 0.32],
    ['plan',       'Plan the experiment',           0.28, 0.40],
    ['experiment', 'Do the experiment',             0.38, 0.68],
    ['analyze',    'Make sense of the results',     0.66, 0.80],
    ['present',    'Board, writing and practice',   0.78, 1.0],
    ['advance',    'After the fair',                1.0,  1.10],
  ],
  ambassador: [
    ['now',       'This week',                      0,    0.05],
    ['found',     'Set up your club',               0.04, 0.20],
    ['grow',      'Grow your club',                 0.18, 0.50],
    ['projects',  'Projects (yours and members\')', 0.20, 0.80],
    ['event',     'Get ready for the fair',         0.75, 1.0],
    ['after',     'After the fair',                 1.0,  1.10],
  ],
};
const DEFAULT_WEEKS = { teacher: 26, student: 12, ambassador: 20 };
/* Club leaders also pick student struggles for their own project; those
   steps land in the club timeline's matching stage. */
const PHASE_ALIAS = {
  ambassador: { idea: 'projects', research: 'projects', plan: 'projects', experiment: 'projects', analyze: 'projects', present: 'event', advance: 'after' },
};

/* ── Steps ─────────────────────────────────────────────────────────
   [id, phase, title, detail, resources[]]. `core` steps are in every
   plan for that role; the rest are added by struggles. */
const S = (id, phase, title, detail, res) => ({ id, phase, title, detail, res: res || [] });

const STEPS = {
  // Teacher core
  t_core_quiz:      S('t_core_quiz', 'now', 'Skim the Teacher Handbook', 'A 20-minute read that explains the whole year. Mark the sections that match the struggles you picked.', ['handbook', 'startHere']),
  t_core_date:      S('t_core_date', 'setup', 'Lock in your fair date and room', 'Pick a date at least 2 weeks before your regional fair\'s registration deadline, then book the gym, cafeteria or library.', ['timeline12', 'stateRes']),
  t_core_register:  S('t_core_register', 'setup', 'Register your fair in your portal', 'Open "My Fair" and add your date, county and categories. It unlocks judge matching near you.', []),
  t_core_kickoff:   S('t_core_kickoff', 'teach', 'Run the classroom kickoff', 'Use the kickoff deck to introduce the fair, then hand out the topic interest survey.', ['kickoff56', 'kickoff78', 'survey56', 'survey78']),
  t_core_proposals: S('t_core_proposals', 'teach', 'Collect project proposals', 'Every student (or team) turns in a one-page proposal. Approve or send back with one suggestion.', ['proposal56', 'proposal78', 'rubric1']),
  t_core_checkin:   S('t_core_checkin', 'teach', 'Hold a progress check', 'Halfway point: notebooks, data so far, and who needs help.', ['rubric2', 'progressTracker']),
  t_core_judges:    S('t_core_judges', 'recruit', 'Request judges', 'Open Judge Matching in your portal and request volunteers near you. Aim for 1 judge per 5-6 projects.', ['judgeMap', 'judgeInvite']),
  t_core_dayof:     S('t_core_dayof', 'logistics', 'Print the day-of checklist', 'Walk through it with your helpers a week out.', ['dayOf', 'signage', 'welcomeSign']),
  t_core_fair:      S('t_core_fair', 'fair', 'Run your fair', 'Set-up, judging, public viewing, awards. Take photos (with permission).', ['dayOf', 'judgeCards', 'certStudent']),
  t_core_after:     S('t_core_after', 'after', 'Thank everyone and send the survey', 'Certificates for judges and volunteers, thank-you notes to donors, and a 5-question survey.', ['certJudge', 'certVolunteer', 'donorCard', 'survey']),
  // Teacher struggles
  t_where_start:    S('t_where_start', 'now', 'Follow the setup guide, start to finish', 'It is written for first-timers: every decision in order, with what to say and what to send.', ['setupGuide', 'setupPage', 'timeline12']),
  t_what_is_fair:   S('t_what_is_fair', 'now', 'See what a finished project looks like', 'Read two student stories and the final-project rubric, so you know the target before you start.', ['stories', 'rubric3', 'implGuide']),
  t_alone:          S('t_alone', 'setup', 'Recruit two helpers, even small ones', 'One colleague for logistics and one parent for judges is enough. Hand them a job description so it is a clear ask.', ['committee', 'volunteerForms']),
  t_admin_buyin:    S('t_admin_buyin', 'setup', 'Send your principal a one-page proposal', 'Fill in the proposal template: dates, standards covered, cost (often $0) and how families are involved.', ['adminProposal', 'onePagerSchools', 'standards', 'schoolBudget']),
  t_no_time:        S('t_no_time', 'setup', 'Fold the fair into lessons you already teach', 'Use the curriculum modules: each lesson doubles as a project milestone, so the fair is the unit, not extra work.', ['currAll', 'curr56', 'curr7', 'curr8', 'lessonPlans', 'subFolder']),
  t_restart:        S('t_restart', 'setup', 'Restart small', 'Start with one grade or one class this year. A small fair that happens beats a big one that does not.', ['setupGuide', 'adminProposal']),
  t_date_venue:     S('t_date_venue', 'setup', 'Choose a date and space with a checklist', 'Avoid testing windows and holidays; check your regional deadline; count tables (one per project plus 10%).', ['timeline12', 'stateRes']),
  t_timeline:       S('t_timeline', 'now', 'Copy the 12-month timeline into your calendar', 'This plan already has dates; the spreadsheet has every smaller task too.', ['timeline12', 'milestones']),
  t_team:           S('t_team', 'setup', 'Build a small committee', 'Judges lead, volunteer lead, set-up lead. Use the job descriptions.', ['committee', 'volunteerForms']),
  t_firsttime_confidence: S('t_firsttime_confidence', 'now', 'Learn the method alongside your students', 'The implementation guide walks you through teaching research and engineering design even if it is new to you.', ['implGuide', 'methodPoster', 'variablesChart']),
  t_topic_help:     S('t_topic_help', 'teach', 'Run a topic-finding lesson', 'Wonder Wall + interest survey + brainstorm sheet. Students leave with three possible questions.', ['wonderWall', 'survey56', 'survey78', 'brainstorm', 'topicWizard']),
  t_method:         S('t_method', 'teach', 'Teach the scientific method with anchor charts', 'Post the method poster and variables chart; use exit tickets to see who is stuck.', ['methodPoster', 'variablesChart', 'exitTickets', 'hypothesis']),
  t_eng_design:     S('t_eng_design', 'teach', 'Offer an engineering design track', 'Define the problem, set criteria, build, test, improve. The grade 7-8 modules include it.', ['curr7', 'curr8', 'designPlanner']),
  t_research_skills:S('t_research_skills', 'teach', 'Teach a 2-day research and citation mini-unit', 'Search log, source summaries and the citation quick guide.', ['researchBook', 'litLog', 'sourceSheet', 'citations']),
  t_data:           S('t_data', 'teach', 'Teach data and graphing before results come in', 'Use the data sheets and graph templates on a practice data set first.', ['dataSheets', 'graphs', 'statsTree', 'formulas']),
  t_writing:        S('t_writing', 'teach', 'Scaffold the abstract and paper', 'Sentence frames in the abstract template; paper template for older students.', ['abstract', 'paper']),
  t_boards:         S('t_boards', 'logistics', 'Board workshop and practice day', 'Show the board checklist, then have students present to a partner with the peer review form.', ['boardCheck', 'boardTemplate', 'trifold', 'peerReview', 'rubric4']),
  t_differentiation:S('t_differentiation', 'teach', 'Plan supports for every learner', 'Tiered project menus, sentence frames, visual vocabulary and extension paths.', ['differentiation', 'vocab56', 'vocab78', 'expMenu']),
  t_motivation:     S('t_motivation', 'teach', 'Make progress visible', 'A class progress tracker and short weekly milestones keep everyone moving.', ['progressTracker', 'bulletin', 'calendars']),
  t_groups:         S('t_groups', 'teach', 'Have every team sign an agreement', 'Roles, deadlines and what happens if someone does not pull their weight.', ['groupAgreement']),
  t_parent_work:    S('t_parent_work', 'teach', 'Keep the work in students\' hands', 'Most work happens in class, notebooks are checked weekly, and the parent letter explains how families can help without doing it.', ['parentLetter', 'labNotebook', 'familyNight']),
  t_tracking:       S('t_tracking', 'teach', 'Track every project in one sheet', 'Milestone tracker plus the Students tab in your portal.', ['milestones', 'progressTracker']),
  t_grading:        S('t_grading', 'teach', 'Grade with the four rubrics', 'Proposal, progress check, final project, presentation. Share them with students on day one.', ['rubric1', 'rubric2', 'rubric3', 'rubric4']),
  t_standards:      S('t_standards', 'setup', 'Map the fair to your standards', 'The alignment map shows which NGSS practices each milestone covers.', ['standards']),
  t_mentors:        S('t_mentors', 'teach', 'Connect advanced students with mentors', 'Students can request a vetted STEM mentor; every message is recorded and visible to you.', ['mentorReq']),
  t_funding:        S('t_funding', 'recruit', 'Make a budget, then ask for it', 'Fill in the budget, then send the sponsorship letter to 5 local businesses and post a classroom project on DonorsChoose.', ['schoolBudget', 'sponsorLetter', 'onePagerDonors', 'donorsChoose']),
  t_supplies:       S('t_supplies', 'recruit', 'Set up a supply closet', 'Use the supplies list to ask for donated boards and materials so no student pays.', ['supplies', 'shopping', 'sponsorLetter']),
  t_sponsors:       S('t_sponsors', 'recruit', 'Invite local sponsors', 'Offer recognition on signs and certificates in return for prizes, boards or volunteers.', ['sponsorLetter', 'onePagerIndustry', 'certPartner']),
  t_judges:         S('t_judges', 'recruit', 'Recruit judges early', 'Request FairGame volunteers in your portal, then email parents\' workplaces, colleges and retired teachers with the template.', ['judgeMap', 'judgeInvite', 'volunteerPage']),
  t_judge_training: S('t_judge_training', 'logistics', 'Send judges a welcome packet', 'Welcome guide, rubric, sample questions and code of conduct - one email a week before.', ['judgeWelcome', 'judgeRubric', 'judgeQuestions', 'judgeConduct', 'judgeFaq', 'scoreCards']),
  t_volunteers:     S('t_volunteers', 'recruit', 'Sign up day-of volunteers', 'Set-up, check-in, runners, clean-up. Intake forms make it simple.', ['volunteerForms', 'committee', 'nameTags']),
  t_registration:   S('t_registration', 'logistics', 'Collect registrations and forms in one place', 'One deadline, one form, one spreadsheet. Send the parent letter with it.', ['parentLetter', 'certNames']),
  t_dayof:          S('t_dayof', 'logistics', 'Plan the run of show', 'Hour-by-hour schedule, table map, signs and table tents.', ['dayOf', 'signage', 'tableTents', 'welcomeSign']),
  t_awards:         S('t_awards', 'logistics', 'Prepare certificates for everyone', 'Mail-merge participation certificates so every student goes home with one.', ['certStudent', 'certMerge', 'certNames']),
  t_virtual:        S('t_virtual', 'logistics', 'Plan an online or hybrid fair', 'Students submit a slide deck and a 3-minute video; judges score online with the same rubric.', ['boardTemplate', 'judgeRubric']),
  t_space:          S('t_space', 'setup', 'Solve space early', 'Split into grade-level sessions, use hallways, or borrow tables from the district.', ['dayOf', 'timeline12']),
  t_safety:         S('t_safety', 'teach', 'Do a safety review of every project', 'Students fill in the risk assessment; you approve before they start.', ['safetyCheck', 'safetyPoster']),
  t_src:            S('t_src', 'teach', 'Get human, animal and hazardous projects approved first', 'Fairs that feed ISEF need SRC/IRB approval before any experiment starts. Check the ISEF rules and your regional fair.', ['isefRules', 'safetyCheck', 'stateRes']),
  t_advance:        S('t_advance', 'setup', 'Learn your pathway to regional, state and ISEF', 'Check which regional fair your school feeds, how many students it takes, and its rules.', ['stateRes', 'isefRules']),
  t_deadlines:      S('t_deadlines', 'setup', 'Put regional deadlines in your calendar now', 'Registration often closes weeks before the regional fair. Work backwards from it.', ['stateRes', 'timeline12']),
  t_family:         S('t_family', 'teach', 'Bring families in', 'Send the parent letter and host a family science night to kick things off.', ['parentLetter', 'familyNight']),
  t_permission:     S('t_permission', 'teach', 'Send permission slips and photo releases', 'One letter covers participation and photos.', ['parentLetter']),
  t_promotion:      S('t_promotion', 'recruit', 'Build excitement', 'Bulletin board, morning announcements and a countdown.', ['bulletin', 'wonderWall']),
  t_after:          S('t_after', 'after', 'Wrap up and plan next year', 'Survey, thank-yous, and note what to change while it is fresh.', ['survey', 'donorCard', 'certJudge']),

  // Student core
  s_core_start:     S('s_core_start', 'now', 'Read the research guide intro', '15 minutes. It shows every step of a project from question to board.', ['researchPage', 'researchRef']),
  s_core_calendar:  S('s_core_calendar', 'now', 'Put your project calendar on the wall', 'Pick the 8- or 12-week calendar. This plan already has dates for you.', ['calendars', 'studentTimeline']),
  s_core_idea:      S('s_core_idea', 'idea', 'Choose a question you can test', 'Write three questions, then pick the one you can test with things you have.', ['brainstorm', 'ideaInventory']),
  s_core_proposal:  S('s_core_proposal', 'idea', 'Get your idea approved', 'Show your teacher your question and plan before you buy anything.', ['proposal56', 'proposal78']),
  s_core_research:  S('s_core_research', 'research', 'Find 5 good sources', 'Log each one and write a short summary.', ['litLog', 'sourceSheet', 'researchBook']),
  s_core_plan:      S('s_core_plan', 'plan', 'Write your hypothesis and procedure', 'Name your variables and write steps someone else could follow.', ['hypothesis', 'designPlanner', 'safetyCheck']),
  s_core_notebook:  S('s_core_notebook', 'experiment', 'Keep a lab notebook every day you work', 'Dates, what you did, what happened, photos.', ['labNotebook', 'photoLog']),
  s_core_run:       S('s_core_run', 'experiment', 'Run your experiment (at least 3 trials)', 'More trials means you can trust your results.', ['dataSheets']),
  s_core_graph:     S('s_core_graph', 'analyze', 'Graph your results and write your conclusion', 'Did the data support your hypothesis? Why or why not?', ['graphs']),
  s_core_board:     S('s_core_board', 'present', 'Make your display board', 'Title, question, hypothesis, procedure, data, conclusion, photos.', ['boardCheck', 'boardTemplate']),
  s_core_practice:  S('s_core_practice', 'present', 'Practice explaining it in 2 minutes', 'Say it out loud to someone 3 times.', ['practice', 'flashcards']),
  s_core_next:      S('s_core_next', 'advance', 'Thank the people who helped, then look at what\'s next', 'If you advanced, check your next fair\'s deadlines right away.', ['thanks', 'stateRes']),
  // Student struggles
  s_where_start:    S('s_where_start', 'now', 'Start with the 7-step overview', 'Read the research guide intro, then just do step 1 this week: brainstorm.', ['researchPage', 'brainstorm', 'studentTimeline']),
  s_no_idea:        S('s_no_idea', 'idea', 'Find an idea from what you already like', 'Use the brainstorm worksheet with the interests you picked, or try the Topic Selection Wizard.', ['brainstorm', 'ideaInventory', 'topicWizard', 'expMenu']),
  s_too_many_ideas: S('s_too_many_ideas', 'idea', 'Score your ideas and pick one', 'Rate each idea on interest, cost, time and safety. The highest total wins.', ['ideaInventory']),
  s_idea_too_big:   S('s_idea_too_big', 'idea', 'Shrink your idea to one testable question', 'Change one thing, measure one thing. "Does X affect Y?"', ['hypothesis', 'designPlanner']),
  s_original:       S('s_original', 'idea', 'Make a common idea your own', 'Take a classic experiment and change the "who, where or what" - your town\'s water, your team\'s sport, your pet.', ['brainstorm', 'stories']),
  s_what_is_fair:   S('s_what_is_fair', 'now', 'See what judges look for', 'Read the student success stories and the self-assessment rubric.', ['stories', 'selfRubric']),
  s_time:           S('s_time', 'now', 'Block 3 short sessions a week', '20-30 minutes, same days every week. Put them in your phone.', ['calendars', 'studentTimeline']),
  s_late:           S('s_late', 'now', 'Use the fast-track plan', 'Pick a simple project you can finish in 2-3 weeks. Your timeline below is already squeezed to fit.', ['expMenu', 'calendars']),
  s_no_school_fair: S('s_no_school_fair', 'now', 'Find a fair you can enter', 'Many regional fairs take students whose schools have no fair. Check your state page, or start a club.', ['stateRes']),
  s_nervous:        S('s_nervous', 'present', 'Practice until it feels normal', 'Judges want you to do well. Practice with the flashcards and a friend.', ['flashcards', 'practice']),
  s_method:         S('s_method', 'plan', 'Learn the scientific method step by step', 'Question, research, hypothesis, experiment, data, conclusion.', ['researchPage', 'hypothesis']),
  s_hypothesis:     S('s_hypothesis', 'plan', 'Write a strong hypothesis', '"If I change ___, then ___ will happen, because ___."', ['hypothesis']),
  s_variables:      S('s_variables', 'plan', 'Name your three kinds of variables', 'What you change, what you measure, and everything you keep the same.', ['designPlanner', 'hypothesis']),
  s_design:         S('s_design', 'plan', 'Plan your experiment on paper first', 'Materials, steps, trials, and how you\'ll record data.', ['designPlanner', 'dataSheets', 'shopping']),
  s_engineering:    S('s_engineering', 'plan', 'Use the engineering design process instead', 'Problem, requirements, build, test, improve. Coding projects count too.', ['designPlanner', 'researchPage']),
  s_research:       S('s_research', 'research', 'Learn to search like a scientist', 'Use the search log and only keep sources you can explain.', ['litLog', 'sourceSheet', 'researchBook', 'notes']),
  s_citations:      S('s_citations', 'research', 'Cite as you go', 'Copy the citation the moment you use a source.', ['citations', 'bibliography']),
  s_data:           S('s_data', 'experiment', 'Set up your data table before you start', 'Columns for each trial, units in the header.', ['dataSheets', 'labNotebook']),
  s_graphs:         S('s_graphs', 'analyze', 'Pick the right graph', 'Bar for categories, line for change over time, scatter for relationships.', ['graphs', 'formulas']),
  s_stats:          S('s_stats', 'analyze', 'Find out if your results mean something', 'Average, range, and (if you\'re older) which test to use.', ['statsTree', 'formulas']),
  s_failed:         S('s_failed', 'analyze', 'Turn "it didn\'t work" into results', 'An unexpected result is still a result. Explain why, and what you\'d change.', ['setback']),
  s_safety:         S('s_safety', 'plan', 'Do a safety check before you start', 'Fill in the risk assessment and have an adult sign it.', ['safetyCheck']),
  s_src:            S('s_src', 'plan', 'Get approval before testing people, animals, bacteria or chemicals', 'Fairs that lead to ISEF need forms signed BEFORE you start. Ask your teacher.', ['isefRules', 'safetyCheck']),
  s_funding:        S('s_funding', 'plan', 'Make a budget and ask for help', 'Price your materials, then ask your teacher - FairGame and local sponsors can often cover costs.', ['budgetStudent', 'shopping']),
  s_materials:      S('s_materials', 'plan', 'Use what you already have', 'Many great projects cost under $10. Your teacher may have a supply closet.', ['shopping', 'budgetStudent', 'expMenu']),
  s_equipment:      S('s_equipment', 'plan', 'Ask about borrowing equipment', 'Your school lab, a local college, or a mentor may lend what you need.', ['coldEmail', 'mentorReq']),
  s_mentor:         S('s_mentor', 'research', 'Ask FairGame for a mentor', 'A vetted STEM professional can guide you. Every message is recorded and your teacher can see it.', ['mentorReq']),
  s_no_adult:       S('s_no_adult', 'now', 'Do most of the work at school', 'Ask your teacher for lab or library time, and use a mentor for questions.', ['mentorReq']),
  s_team_conflict:  S('s_team_conflict', 'idea', 'Write a team agreement', 'Who does what, by when, and what happens if someone doesn\'t.', ['groupAgreement']),
  s_writing:        S('s_writing', 'present', 'Write your abstract with the template', '250 words: question, method, results, conclusion.', ['abstract', 'paper']),
  s_board:          S('s_board', 'present', 'Lay out your board first', 'Plan it on the template, then print and glue.', ['boardTemplate', 'trifold', 'boardCheck']),
  s_presenting:     S('s_presenting', 'present', 'Practice with real judge questions', 'Answer every flashcard out loud.', ['flashcards', 'practice', 'peerReview']),
  s_advance:        S('s_advance', 'advance', 'Know your path to regional, state and ISEF', 'Find which fair your school feeds and its deadlines.', ['stateRes', 'isefRules']),
  s_forms:          S('s_forms', 'plan', 'Make a forms and deadlines list', 'Write every form and due date in one place.', ['studentTimeline', 'isefRules']),
  s_club:           S('s_club', 'now', 'Start a club at your school', 'Ask a teacher to sponsor it and tell your regional fair director. FairGame has a whole kit for club leaders.', ['ambOnePager', 'pitchDeck']),

  // Club leader core
  a_core_start:     S('a_core_start', 'now', 'Read the club leader one-pager', 'What a FairGame club does and what you can ask for.', ['ambOnePager']),
  a_core_first:     S('a_core_first', 'found', 'Hold your first meeting', 'Introduce the fair, share project ideas, set a regular meeting time.', ['pitchDeck', 'brainstorm']),
  a_core_members:   S('a_core_members', 'grow', 'Add members in your portal', 'Open "My Students" and add everyone, so you can track paperwork.', []),
  a_core_projects:  S('a_core_projects', 'projects', 'Help every member pick a project', 'Run a brainstorming meeting with the worksheet.', ['brainstorm', 'ideaInventory']),
  a_core_event:     S('a_core_event', 'event', 'Practice day before the fair', 'Members present to each other with the peer review form.', ['peerReview', 'flashcards']),
  a_core_after:     S('a_core_after', 'after', 'Celebrate and say thank you', 'Thank your sponsor, judges and mentors.', ['mentorThanks', 'thanks']),
  a_where_start:    S('a_where_start', 'now', 'Follow the club starter steps', 'Sponsor, approval, first meeting, members. One step a week.', ['ambOnePager', 'pitchDeck']),
  a_sponsor:        S('a_sponsor', 'found', 'Ask a teacher to sponsor your club', 'Pick a science teacher you like, show them the pitch deck, and ask for 30 minutes a month.', ['pitchDeck', 'ambOnePager']),
  a_approval:       S('a_approval', 'found', 'Get your school\'s approval', 'Your sponsor can help you fill in your school\'s club form. Bring the one-pager.', ['ambOnePager']),
  a_recruit:        S('a_recruit', 'grow', 'Recruit members', 'Announcements, a poster, and the bring-a-friend program.', ['outreachEmail', 'bringFriend', 'bulletin']),
  a_meetings:       S('a_meetings', 'grow', 'Plan your next four meetings', 'Ideas, research, experiment check-in, practice day.', ['brainstorm', 'researchPage', 'peerReview']),
  a_keep:           S('a_keep', 'grow', 'Keep members coming back', 'Short meetings, snacks, small goals, and celebrate progress.', ['progressTracker', 'bringFriend']),
  a_funding:        S('a_funding', 'grow', 'Ask for funding together with your sponsor', 'A short budget and a sponsor letter (signed by your teacher).', ['budgetStudent', 'sponsorLetter', 'onePagerDonors']),
  a_run_fair:       S('a_run_fair', 'found', 'Plan a school fair with your sponsor', 'Your teacher sponsor should register the fair; you can lead the student side.', ['setupGuide', 'timeline12', 'adminProposal']),
  a_judges:         S('a_judges', 'event', 'Ask for judges and mentors', 'Your sponsor can request judges; members can ask for mentors.', ['judgeMap', 'mentorReq', 'coldEmail']),
  a_parents:        S('a_parents', 'grow', 'Tell parents about the club', 'Send home the parent letter (your sponsor signs it).', ['parentLetter', 'familyNight']),
  a_balance:        S('a_balance', 'now', 'Share the work', 'Pick a co-leader and split jobs: meetings, members, events.', ['committee']),
  a_promotion:      S('a_promotion', 'grow', 'Get the word out', 'Morning announcements, posters and the outreach email.', ['outreachEmail', 'bulletin']),
  a_college:        S('a_college', 'after', 'Write down what you led', 'Track members, events and impact now - it becomes your college story.', ['collegeStory', 'linkedin']),
};

const CORE = {
  teacher: ['t_core_quiz', 't_core_date', 't_core_register', 't_core_judges', 't_core_kickoff', 't_core_proposals', 't_core_checkin', 't_core_dayof', 't_core_fair', 't_core_after'],
  student: ['s_core_start', 's_core_calendar', 's_core_idea', 's_core_proposal', 's_core_research', 's_core_plan', 's_core_notebook', 's_core_run', 's_core_graph', 's_core_board', 's_core_practice', 's_core_next'],
  ambassador: ['a_core_start', 'a_core_first', 'a_core_members', 'a_core_projects', 'a_core_event', 'a_core_after'],
};

/* Project ideas, from interests. */
const IDEAS = {
  animals: 'Does the color of a bird feeder change how many birds visit?',
  plants: 'How does the amount of light affect how fast bean plants grow?',
  space: 'How does the angle of a solar panel change the power it makes through the day?',
  chemistry: 'Which household liquid dissolves eggshell (calcium carbonate) fastest?',
  coding: 'Can a simple program predict tomorrow\'s temperature from the last week?',
  ai: 'How accurately can a free image-recognition tool identify local leaves?',
  engineering: 'Which bridge design holds the most weight for the same amount of paper?',
  medicine: 'Does a short walk change reaction time?',
  environment: 'How much microplastic is in water from different places in your town?',
  food: 'How does temperature affect how fast yeast makes bread rise?',
  sports: 'Does ball pressure change how high a basketball bounces?',
  psychology: 'Does background music change how many words people remember?',
  math: 'How well does the Fibonacci pattern describe pinecones and sunflowers near you?',
  music: 'How does string length change the pitch of a homemade guitar?',
  art: 'Which natural dyes fade least in sunlight?',
  weather: 'Does a homemade barometer predict rain as well as the forecast?',
  energy: 'Which fruit or vegetable makes the strongest battery?',
  water: 'Which simple filter cleans muddy water best?',
  games: 'Does playing a fast video game improve reaction time?',
};

/* ── Plan building ─────────────────────────────────────────────── */
function labelFor(role, id) {
  const groups = (QUIZ[role] || {}).struggles || {};
  for (const g of Object.values(groups)) for (const [k, l] of g) if (k === id) return l;
  for (const r of Object.keys(QUIZ)) for (const g of Object.values(QUIZ[r].struggles)) for (const [k, l] of g) if (k === id) return l;
  return id;
}

function fairDate(a, now) {
  if (a.date_known === 'exact' && /^\d{4}-\d{2}-\d{2}$/.test(a.fair_date || '')) {
    const d = new Date(a.fair_date + 'T12:00:00');
    if (d > now) return { date: d, guessed: false };
  }
  if (a.date_known === 'month' && a.fair_month) {
    const m = Number(a.fair_month) - 1;
    let y = now.getFullYear();
    const d = new Date(y, m, 15, 12);
    if (d <= now) d.setFullYear(y + 1);
    return { date: d, guessed: true };
  }
  return null;
}

function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }

/* answers -> { fair, guessedDate, phases:[{id,label,start,end,steps:[...]}], ideas, notices }
   rules: grade rules from fair_grade_rules (county-matched by the caller). */
function build(role, answers, opts) {
  const a = answers || {};
  const now = (opts && opts.now) || new Date();
  const fd = fairDate(a, now);
  const weeks = DEFAULT_WEEKS[role] || 12;
  const end = fd ? fd.date : addDays(now, weeks * 7);
  const span = Math.max(14, Math.round((end - now) / 864e5));
  const phases = (PHASES[role] || PHASES.student).map(([id, label, s, e]) => ({
    id, label,
    start: addDays(now, Math.round(span * s)),
    end: addDays(now, Math.max(1, Math.round(span * e))),
    steps: [],
  }));
  const byPhase = Object.fromEntries(phases.map(p => [p.id, p]));
  const seen = {};
  const add = (id, reason) => {
    const st = STEPS[id];
    if (!st) return;
    const phase = byPhase[st.phase] ? st.phase : (PHASE_ALIAS[role] || {})[st.phase];
    if (!byPhase[phase]) return;
    if (seen[id]) { if (reason && !seen[id].because.includes(reason)) seen[id].because.push(reason); return; }
    seen[id] = { ...st, phase, because: reason ? [reason] : [], resources: st.res.map(k => R[k] ? { key: k, title: R[k][0], url: R[k][1] } : null).filter(Boolean) };
    byPhase[phase].steps.push(seen[id]);
  };
  const struggles = Array.isArray(a.struggles) ? a.struggles : [];
  // Struggle steps first, so what they asked about leads each phase.
  struggles.forEach(s => add(s, labelFor(role, s)));
  (CORE[role] || []).forEach(id => add(id, null));

  // Each step gets a due date spread across its phase.
  phases.forEach(p => {
    const n = p.steps.length;
    p.steps.forEach((st, i) => {
      const f = n === 1 ? 1 : (i + 1) / n;
      st.due = new Date(p.start.getTime() + (p.end - p.start) * f);
    });
  });

  const ideas = role !== 'teacher' && (a.interests || []).length
    ? a.interests.map(k => IDEAS[k]).filter(Boolean).slice(0, 6) : [];

  // Grade rules: is anyone here below the minimum?
  const notices = [];
  (opts && opts.rules || []).forEach(r => {
    const min = r.grade_min;
    let applies = true, mine = null;
    if (role === 'teacher') {
      const gs = (a.grades || []).map(Number);
      mine = gs.length ? gs.some(g => g < min) : null;
    } else if (a.grade !== undefined && a.grade !== '') {
      mine = Number(a.grade) < min;
    }
    notices.push({ ...r, below: mine === true, applies });
  });

  const tight = fd && span < (role === 'student' ? 35 : 60);
  return { role, fair: end, fairKnown: !!fd, guessedDate: !fd || fd.guessed, tight, span, phases: phases.filter(p => p.steps.length), ideas, notices, struggles: struggles.map(s => labelFor(role, s)) };
}

function allStrugglesFor(role) {
  return Object.values((QUIZ[role] || {}).struggles || {}).flat();
}

window.FG_PLAN = { QUIZ, PHASES, STEPS, RESOURCES: R, build, labelFor, allStrugglesFor, IDEAS };
})();
