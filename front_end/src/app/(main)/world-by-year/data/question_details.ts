import { QuestionDetails } from "./questions";

// Sample content, standing in for what the API returns for each question:
// resolution criteria, fine print, background, open and close dates, the top
// comments and key factors. It is not real question content and, like the
// API's, it is not translated.
export const SAMPLE_QUESTION_DETAILS: Record<string, QuestionDetails> = {
  he1: {
    openedAt: 2023.2,
    closesAt: 2035.0,
    commentCount: 23,
    resolutionCriteria:
      "Resolves when a prospective trial published in a peer-reviewed journal reports that an AI reading screening mammograms on its own had higher sensitivity than board-certified radiologists, at equal or better specificity.",
    background:
      "Several retrospective studies since 2020 found AI matching or beating radiologists on screening mammograms. Prospective trials, which follow real patients forward, are rarer, and most test AI as a second reader rather than on its own.",
    keyFactors: [
      {
        direction: "earlier",
        strength: 3,
        text: "A large Swedish randomised trial found AI-supported screening detected 29% more cancers without raising false positives.",
      },
      {
        direction: "later",
        strength: 2,
        text: "Most prospective trials test AI as a helper to radiologists, not against them, so few are designed to settle this question.",
      },
    ],
    comments: [
      {
        author: "example_user_4",
        postedAt: 2026.1,
        votes: 19,
        text: "Retrospective studies already show AI ahead. The rare part is a prospective, head-to-head design with AI reading alone, and two of those are recruiting now.",
      },
      {
        author: "example_user_9",
        postedAt: 2024.7,
        votes: 8,
        text: "Sensitivity at equal specificity is a high bar in a prospective setting. Recall rates differ a lot between countries, which makes the comparison noisy.",
      },
    ],
  },
  he5: {
    openedAt: 2023.8,
    closesAt: 2040.0,
    commentCount: 9,
    resolutionCriteria:
      "Resolves when a peer-reviewed study reports an AI system passing an objective structured clinical examination with real or standardised patients, scored by examiners at or above the pass mark for board-certified family physicians.",
    background:
      "Language models passed written medical licensing exams in 2023. A clinical exam is harder to automate: the candidate has to take a history, examine and explain, and examiners score the encounter as a whole.",
    comments: [
      {
        author: "example_user_5",
        postedAt: 2026.5,
        votes: 11,
        text: "Voice and video are good enough now. The hold-up is who agrees to run the exam and score it, not whether a model could pass.",
      },
    ],
  },
  he4: {
    openedAt: 2021.4,
    closesAt: 2045.0,
    commentCount: 48,
    resolutionCriteria:
      "Resolves on the date the FDA grants full approval (an approved NDA or BLA) to a drug whose lead compound was identified primarily by an AI system, as described in the sponsor’s filings or in a peer-reviewed paper.",
    finePrint:
      "Accelerated approval and emergency use authorisation do not count. Approvals by other regulators, such as the EMA, do not count. If the “primarily by AI” claim is disputed, Metaculus admins decide from the sponsor’s own account of the discovery.",
    background:
      "Taking a drug from target to approval usually takes ten to fifteen years. Since about 2020, companies have used machine learning to pick targets and design molecules, and the first of those molecules entered human trials that year. By 2025 several had reached Phase 2, which is where most of the remaining time and risk sits.",
    keyFactors: [
      {
        direction: "earlier",
        strength: 3,
        text: "Several AI-designed molecules are already in Phase 2 trials, and one fibrosis drug reported positive Phase 2a results in 2025.",
      },
      {
        direction: "later",
        strength: 3,
        text: "Phase 3 trials usually take three to four years, and about half of the drugs that enter Phase 3 never reach approval.",
      },
      {
        direction: "earlier",
        strength: 2,
        text: "The FDA’s 2025 draft guidance on AI in drug development gives sponsors a clearer way to describe the model’s role in a filing.",
      },
      {
        direction: "later",
        strength: 2,
        text: "“Primarily by AI” is hard to show. Sponsors rarely disclose how much of the discovery the model did and how much chemists did.",
      },
    ],
    comments: [
      {
        author: "example_user_1",
        postedAt: 2026.75,
        votes: 41,
        text: "The bottleneck is Phase 3, not discovery. Count the AI-origin molecules in Phase 2 today, apply normal attrition, and you get roughly one approval around 2030–31. I’m a little ahead of the community because a rare-disease filing could get by with a smaller pivotal trial.",
      },
      {
        author: "example_user_2",
        postedAt: 2026.85,
        votes: 27,
        featured: true,
        text: "Most of the “AI-discovered” pipeline had heavy medicinal chemistry after the model’s first hit. If admins read “primarily” strictly, the first approvals may not count, which is why I’m two years later than the median.",
      },
      {
        author: "example_user_3",
        postedAt: 2025.6,
        votes: 12,
        text: "Watch the fibrosis Phase 2b readout next year. A clean result there would pull my median in by about a year.",
      },
      {
        author: "example_user_6",
        postedAt: 2022.3,
        votes: 9,
        text: "Opened this expecting the early 2030s. The first AI-designed molecule entering trials in 2020 is the clock to watch: add the usual eight to ten years.",
      },
    ],
  },
  he2: {
    openedAt: 2022.9,
    closesAt: 2040.0,
    commentCount: 14,
    resolutionCriteria:
      "Resolves when the FDA clears or approves a device that lets an AI act as the only first reader of routine screening mammograms in the US, with a radiologist reviewing only the cases it flags.",
    background:
      "In Europe, some screening programmes already use AI to replace one of the two human readers. US screening uses a single radiologist, so an AI first reader would replace the only human read for most women.",
    keyFactors: [
      {
        direction: "later",
        strength: 2,
        text: "US screening uses one reader, not two, so there is no second human to keep in the loop while the AI is trusted.",
      },
    ],
    comments: [
      {
        author: "example_user_7",
        postedAt: 2026.3,
        votes: 15,
        text: "The FDA tends to follow evidence from European double-reading programmes. Watch for one of them replacing both readers, not just one.",
      },
      {
        author: "example_user_8",
        postedAt: 2025.2,
        votes: 6,
        text: "Malpractice liability will slow this more than the science does.",
      },
    ],
  },
  l6: {
    openedAt: 2023.1,
    closesAt: 2050.0,
    commentCount: 31,
    resolutionCriteria:
      "Resolves when an expert panel convened by Metaculus judges that a discovery made mainly by an AI system ranks among the five most important scientific discoveries of its decade.",
    background:
      "AI systems have already produced results that scientists rely on, such as predicted protein structures. Whether one of them counts as a discovery by the AI, rather than a tool used by people, is the hard part of this question.",
    comments: [
      {
        author: "example_user_10",
        postedAt: 2026.6,
        votes: 22,
        text: "Protein structure prediction would arguably have counted if the panel had existed in 2021. That makes me think the bar is lower than the title suggests.",
      },
      {
        author: "example_user_11",
        postedAt: 2024.9,
        votes: 10,
        text: "Panels are conservative about crediting tools. I expect the first case to be argued for years.",
      },
    ],
  },
  he3: {
    openedAt: 2024.3,
    closesAt: 2045.0,
    commentCount: 6,
    resolutionCriteria:
      "Resolves when a nationally representative survey finds that more than half of US primary-care visits begin with an AI system taking the patient’s history and routing the visit.",
    background:
      "Many clinics already use online forms and chatbots before a visit. This asks when an AI consult becomes the usual first step, not an option.",
    comments: [
      {
        author: "example_user_12",
        postedAt: 2026.4,
        votes: 7,
        text: "Large health systems will get there first, small practices last. Half of all visits is a long tail.",
      },
    ],
  },
  he6: {
    openedAt: 2024.6,
    closesAt: 2050.0,
    commentCount: 0,
    resolutionCriteria:
      "Counts if any US state law or regulation lets an AI system issue or renew a prescription for a routine medication with no physician, nurse practitioner or pharmacist signing that prescription. A pilot limited to one health system counts if state law authorises it.",
    background:
      "US states decide who may prescribe. Some have widened prescribing to pharmacists for contraception and other routine drugs.",
  },
  mq10411: {
    openedAt: 2022.4,
    closesAt: 2050.0,
    commentCount: 64,
    resolutionCriteria:
      "Resolves on the date a Nobel Prize is announced whose citation credits an AI system, or whose laureates say the prize-winning work was done mainly by an AI system.",
    background:
      "Nobel Prizes are awarded to people and organisations, not to software. The 2024 chemistry prize went to people who built an AI system for predicting protein structures.",
    keyFactors: [
      {
        direction: "later",
        strength: 3,
        text: "The Nobel statutes name persons and organisations as laureates, so an AI would first need a rule change or a citation that credits it.",
      },
    ],
    comments: [
      {
        author: "example_user_13",
        postedAt: 2024.8,
        votes: 33,
        text: "The 2024 chemistry prize is the closest we’ve come, and it went to the people. I don’t see the committee changing that within twenty years.",
      },
      {
        author: "example_user_14",
        postedAt: 2026.2,
        votes: 14,
        text: "The question also counts a prize where laureates say the AI did the work. That is a much easier path than a rule change.",
      },
    ],
  },
  he7: {
    openedAt: 2020.5,
    closesAt: 2050.0,
    commentCount: 4,
    resolutionCriteria:
      "Resolves on the first year for which final CDC mortality data report US life expectancy at birth above 81.0 years.",
    background:
      "US life expectancy was 78.8 years in 2019, fell during the pandemic, and was 78.4 years in 2023.",
    comments: [
      {
        author: "example_user_15",
        postedAt: 2025.9,
        votes: 5,
        text: "Gains of about 0.2 years a year would get there in the late 2030s. Recent years have been slower than that.",
      },
    ],
  },
};
