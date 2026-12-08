/**
 * Guessing a lead's gender from the name (services/nameGender.ts). Cases from real lead names.
 */
import { guessGender, foldName } from '../services/nameGender';

const cases: [string, string][] = [
  // plain first names, any case, with surnames and initials
  ['Praveen', 'male'], ['KANDULA PRAVEEN KUMAR', 'male'], ['k.vijay prakash', 'male'], ['G. Abhiram', 'male'],
  ['Bootla Manasa', 'female'], ['PASHAM ANISHA', 'female'], ['D.veera deepika', 'female'], ['ashwitha_reddy_19', 'female'],
  // spellings fold together
  ['Sreenivas', 'male'], ['Nithin Kondabathini', 'male'], ['Seetha Devi', 'female'], ['Pooja', 'female'], ['Laxmi', 'female'],
  // markers settle it
  ['Kiran Kumar', 'male'], ['Simran Kaur', 'female'], ['Sai Kumari', 'female'], ['Rama Devi', 'female'],
  // compound names: the strong part wins; between compound parts the last one wins
  ['Krishna Priya', 'female'], ['Lakshmi Narayana', 'male'], ['Venkata Lakshmi', 'female'], ['N. Bhavani Lakshmi', 'female'],
  ['Achutha Siva Padma Anuhya', 'female'], ['Ravi teja', 'male'],
  // written as one word
  ['Saikrishna', 'male'], ['Katakam Srinivasrao', 'male'], ['Ch sushmasri', 'female'], ['Divyanaidu', 'female'],
  ['RACHABANTI NAGASRAVYA', 'female'], ['Pavankumar', 'male'],
  // unsure → unknown
  ['Sai', 'unknown'], ['Kiran', 'unknown'], ['Lucky 💫', 'unknown'], ['Jaya Sri', 'unknown'], ['Anitha Prasad', 'unknown'],
  ['శంకర రెడ్డి', 'unknown'], ['9949636626', 'unknown'], ['', 'unknown'], ['testing for intern', 'unknown'],
  // past mistakes: initials are not titles; Bhanu is not "Banu"; Subba is not "Shubha"; Syed says nothing
  ['MS DIMPUPRASAD REDDY', 'unknown'], ['Bhanu', 'male'], ['Thangadancha Subba Reddy', 'unknown'], ['Ayesha Syed', 'female'],
];

it.each(cases)('%s → %s', (name, want) => {
  expect(guessGender(name)).toBe(want);
});

it('folds spellings', () => {
  expect(foldName('Sreenivas')).toBe(foldName('Srinivas'));
  expect(foldName('Deepika')).toBe(foldName('Dipika'));
  expect(foldName('Jyothi')).toBe(foldName('Jyoti'));
});
