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
    heading: 'About me.',
    introduction: "I'm Abhishek Kachchhi, an aspiring software developer and cybersecurity enthusiast based in Winnipeg, Canada. I enjoy understanding how things work, building solutions, and exploring how technology can be made more secure.",
    education: Object.freeze({
      label: 'Education',
      institution: 'University of Winnipeg',
      status: 'Graduating soon'
    }),
    technicalInterests: Object.freeze({
      label: 'Technical interests',
      items: Object.freeze(['Software Development', 'Cybersecurity', 'Networking', 'Creative Development'])
    }),
    personalInterests: Object.freeze({
      label: 'Beyond technology',
      items: Object.freeze([
        { title: 'Photography', icon: 'camera' },
        { title: 'Music', icon: 'music' },
        { title: 'Learning Guitar', icon: 'guitar' }
      ])
    })
  })
});
