import type {
  BoardOption,
  ClassOption,
  MediumOption,
  StreamOption,
  StudentProfile,
} from '../types/nightowl';

export const BOARDS: BoardOption[] = [
  'CBSE',
  'ICSE',
  'Maharashtra State Board',
  'UP Board',
  'Bihar Board',
  'Rajasthan',
  'Gujarat',
  'Tamil Nadu',
  'Karnataka',
  'West Bengal',
  'University/College',
  'Other',
];

export const CLASSES: ClassOption[] = ['9th', '10th', '11th', '12th', 'FY', 'SY', 'TY'];

export const STREAMS: StreamOption[] = [
  'Science PCM',
  'Science PCB',
  'Commerce',
  'Arts/Humanities',
  'Engineering',
  'General',
];

export const MEDIUMS: MediumOption[] = ['English', 'Hindi', 'Marathi', 'Hinglish'];

export function getCourseKey(profile: StudentProfile): string {
  return `${profile.board}::${profile.classYear}::${profile.stream}`;
}

export function getCoursePresetSubjects(profile: StudentProfile): string[] {
  const { board, classYear, stream } = profile;
  const isCollege =
    classYear === 'FY' ||
    classYear === 'SY' ||
    classYear === 'TY' ||
    board === 'University/College';
  const isJunior = classYear === '9th' || classYear === '10th';
  const isMaharashtra = board === 'Maharashtra State Board';
  const isIcse = board === 'ICSE';

  if (isCollege) {
    if (stream === 'Engineering') {
      if (classYear === 'FY') {
        return [
          'Engineering Mathematics',
          'Engineering Physics',
          'Engineering Chemistry',
          'Engineering Mechanics',
          'C Programming',
          'Basic Electrical Engineering',
        ];
      }
      if (classYear === 'SY') {
        return [
          'Engineering Mathematics III',
          'Data Structures & Algorithms',
          'Digital Logic Design',
          'Discrete Mathematics',
          'DBMS',
          'Computer Organization',
        ];
      }
      return [
        'Operating Systems',
        'Computer Networks',
        'DBMS',
        'Software Engineering',
        'Theory of Computation',
        'Machine Learning',
      ];
    }

    if (stream === 'Commerce') {
      if (classYear === 'FY') {
        return [
          'Financial Accounting',
          'Business Economics',
          'Business Mathematics',
          'Commerce & Management',
          'Business Communication',
          'Information Technology (IT)',
        ];
      }
      if (classYear === 'SY') {
        return [
          'Corporate Accounting',
          'Cost Accounting',
          'Macroeconomics',
          'Business Law',
          'Auditing',
          'Information Technology (IT)',
        ];
      }
      return [
        'Financial Management',
        'Direct & Indirect Taxation',
        'Cost & Management Accounting',
        'International Economics',
        'Marketing Management',
      ];
    }

    if (stream === 'Science PCM') {
      return [
        'Calculus & Real Analysis',
        'Linear Algebra',
        'Classical Mechanics',
        'Electromagnetism',
        'Physical Chemistry',
        'Computer Science',
      ];
    }

    if (stream === 'Science PCB') {
      return [
        'Cell Biology & Genetics',
        'Biochemistry',
        'Organic Chemistry',
        'Botany',
        'Zoology',
        'Microbiology',
      ];
    }

    if (stream === 'Arts/Humanities') {
      return [
        'History',
        'Political Science',
        'Macroeconomics',
        'Sociology',
        'Psychology',
        'English Literature',
        'Hindi',
        'Marathi',
      ];
    }

    return [
      'Environmental Studies',
      'Communication Skills',
      'Quantitative Aptitude',
      'Economics',
      'Computer Fundamentals',
    ];
  }

  if (isJunior) {
    if (isIcse) {
      return [
        'Mathematics',
        'Physics',
        'Chemistry',
        'Biology',
        'History & Civics',
        'Geography',
        'English',
        'Hindi',
        'Computer Applications',
      ];
    }
    if (isMaharashtra) {
      return [
        'Algebra (Maths I)',
        'Geometry (Maths II)',
        'Science & Technology',
        'History & Political Science',
        'Geography',
        'English',
        'Marathi',
        'Hindi',
        'Information Technology (IT)',
      ];
    }
    return [
      'Mathematics',
      'Science',
      'Social Science',
      'English',
      'Hindi',
      'Marathi',
      'Information Technology (IT)',
      'Computer Science',
    ];
  }

  // 11th & 12th Senior Secondary (includes languages & optional subjects)
  if (stream === 'Science PCM') {
    return isMaharashtra
      ? [
          'Physics',
          'Chemistry',
          'Mathematics & Statistics',
          'English',
          'Hindi',
          'Marathi',
          'Information Technology (IT)',
          'Computer Science',
        ]
      : [
          'Physics',
          'Chemistry',
          'Mathematics',
          'English',
          'Hindi',
          'Marathi',
          'Information Technology (IT)',
          'Computer Science',
          'Physical Education',
        ];
  }

  if (stream === 'Science PCB') {
    return [
      'Physics',
      'Chemistry',
      'Biology',
      'English',
      'Hindi',
      'Marathi',
      'Information Technology (IT)',
      'Computer Science',
      'Psychology',
      'Mathematics',
    ];
  }

  if (stream === 'Commerce') {
    return isMaharashtra
      ? [
          'Book-Keeping & Accountancy',
          'Economics',
          'Organisation of Commerce (OCM)',
          'Secretarial Practice (SP)',
          'Mathematics & Statistics',
          'English',
          'Hindi',
          'Marathi',
          'Information Technology (IT)',
          'Computer Science',
        ]
      : [
          'Accountancy',
          'Business Studies',
          'Economics',
          'Mathematics',
          'English',
          'Hindi',
          'Marathi',
          'Information Technology (IT)',
          'Computer Science',
          'Informatics Practices',
        ];
  }

  if (stream === 'Arts/Humanities') {
    return [
      'History',
      'Political Science',
      'Economics',
      'Geography',
      'Sociology',
      'Psychology',
      'English',
      'Hindi',
      'Marathi',
      'Information Technology (IT)',
      'Computer Science',
    ];
  }

  if (stream === 'Engineering') {
    return [
      'Physics',
      'Chemistry',
      'Mathematics',
      'Computer Science',
      'Information Technology (IT)',
      'Engineering Graphics',
      'English',
    ];
  }

  return [
    'English',
    'Mathematics',
    'Economics',
    'History',
    'Hindi',
    'Marathi',
    'Information Technology (IT)',
    'Computer Science',
  ];
}

export function getDefaultSelectedSubjects(profile: StudentProfile): string[] {
  const presets = getCoursePresetSubjects(profile);
  // Start with the first 5 core subjects selected so optional/language combinations are easy to toggle
  return presets.slice(0, Math.min(5, presets.length));
}

export function getSuggestedSubjects(profile: StudentProfile): string[] {
  return getCoursePresetSubjects(profile);
}
