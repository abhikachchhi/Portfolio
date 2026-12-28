/**
 * Centralized personal and editorial content for Home, About, and Contact.
 *
 * Edit this file to update names, biography, education, interests, optional
 * photographs, résumé URL, and social links across the site. Empty optional
 * fields are automatically omitted from the rendered pages.
 */
export const SITE_CONTENT = Object.freeze({
  identity: Object.freeze({
    shortName: 'Abhi',
    fullName: 'Abhishek Kachchhi',
    location: 'Winnipeg, Canada',
    locationUpper: 'WINNIPEG, CANADA',
    coordinates: '49.8844°N 97.1464°W'
  }),

  links: Object.freeze({
    // Add a URL (e.g., '/media/resume.pdf' or external link) to enable the Resume button.
    resumeUrl: '',
    email: Object.freeze({
      label: 'Email',
      display: 'abhikachchhi@gmail.com',
      href: 'mailto:abhikachchhi@gmail.com'
    }),
    linkedin: Object.freeze({
      label: 'LinkedIn',
      display: 'linkedin.com/in/abhishekkachchhi',
      href: 'https://www.linkedin.com/in/abhishekkachchhi/'
    }),
    github: Object.freeze({
      label: 'GitHub',
      display: 'github.com/abhikachchhi',
      href: 'https://github.com/abhikachchhi'
    })
  }),

  home: Object.freeze({
    roleLabel: 'SOFTWARE DEVELOPMENT / CYBERSECURITY',
    heading: "Hi, I'm Abhi",
    intro: 'I build thoughtful digital experiences and explore the security behind them.',
    primaryCta: Object.freeze({
      label: 'Explore my work',
      path: 'projects'
    }),
    secondaryCta: Object.freeze({
      label: 'Resume'
    })
  }),

  about: Object.freeze({
    heading: 'About',
    introduction: Object.freeze([
      "I'm Abhishek Kachchhi, a developer and cybersecurity enthusiast based in Winnipeg, Canada, approaching graduation from the University of Winnipeg.",
      "I've always been curious about how things work, from the systems behind everyday technology to the details that make digital experiences intuitive and secure. I enjoy building things, solving problems, and learning through experimentation.",
      'My interests lie equally in software development and cybersecurity. I believe building software and understanding how to protect it go hand in hand.'
    ]),

    technicalInterests: Object.freeze({
      label: 'Technical Interests',
      items: Object.freeze([
        Object.freeze({
          title: 'Software Development',
          description: 'Building functional, intuitive web applications and reliable backend systems.'
        }),
        Object.freeze({
          title: 'Cybersecurity',
          description: 'Exploring application security, threat modelling, and secure system design.'
        }),
        Object.freeze({
          title: 'Networking & Infrastructure',
          description: 'Understanding how systems communicate, connect, and operate together.'
        }),
        Object.freeze({
          title: 'Creative Development',
          description: 'Experimenting with interactive graphics, WebGL, and immersive digital experiences.'
        })
      ])
    }),

    education: Object.freeze({
      label: 'Education',
      institution: 'The University of Winnipeg',
      status: 'Graduating soon',
      location: 'Winnipeg, Canada',
      // Optional fields — leave empty until confirmed so no placeholders render.
      degree: '',
      major: '',
      capstone: Object.freeze({
        name: 'Orion',
        summary: 'Senior systems development capstone project.',
        // Matches an entry in ProjectCatalog.js if available, or set `route` directly (e.g. '/projects/orion').
        projectId: 'orion',
        route: ''
      })
    }),

    personalInterests: Object.freeze({
      heading: 'Beyond the screen',
      paragraphs: Object.freeze([
        "Away from my screen, I enjoy photography and music. I'm drawn to photography because it offers a different way of observing the world and noticing details that are often overlooked.",
        "I've also started exploring the world of guitar. I'm still at the beginning of that journey, but I enjoy the idea of learning something creative outside technology.",
        "Whether it's writing code, capturing a photograph, or learning a new skill, curiosity is what keeps me moving forward."
      ]),
      // Optional photography entries: { src: '/media/photo.jpg', alt: 'Description', caption: 'Optional caption' }
      photos: Object.freeze([])
    })
  })
});
