const PEOPLE = [
  { name: "Kriti", profile: "https://www.linkedin.com/in/kritikarunam/" },
  { name: "Ajay", profile: "https://www.linkedin.com/in/ajaychakali/" },
];

/** Who made this. It opens a new tab, so that a half-written note or form is not lost. */
const Person = ({ name, profile }) => (
  <a href={profile} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold underline underline-offset-4 hover:text-navy">
    {name}{" "}<span className="sr-only">on LinkedIn, opens in a new tab</span>
  </a>
);

const BuiltBy = () => (
  <p>Built by: <Person {...PEOPLE[0]} /> and <Person {...PEOPLE[1]} /></p>
);

export default BuiltBy;
