const acronyms = new Set(
  "ACM VIT ACMW AI ML API CLI RPG CTF ICPC RCPC SDG FAQ OS OCS UI UX SDK CSS HTML JSON XML HTTP HTTPS URL SQL IPFS OWASP ZAP ESP IDF AWS GCP VR AR PCB VLSI FPGA JWT REST NLP GAN LLM CNN RNN STEM MLH GSAP SVG PNG JPEG JPG GIF PDF RSS ZIP AVIF WEBM MP3 MP4 IT CSE ECE EEE CEO CTO COO CASA GREP FOSS KSL GPN BITS TTA IBM CIS GCC GIMP GNU LLVM MQTT SDL NGINX CPU GPU RAM DOM JSX JS TS NASA NVIDIA AMD OSINT".split(" "),
);

export function titleCaseIfUppercase(text: string): string {
  if (text !== text.toUpperCase() || /^\s*#[\da-f]{3,8}\s*$/i.test(text)) return text;
  return text.replace(/\p{Lu}[\p{Lu}\p{N}]*(?:['’][\p{Lu}\p{N}]+)*/gu, (word) => {
    if (acronyms.has(word)) return word;
    const possessive = word.match(/^(.+)(['’])S$/u);
    if (possessive && acronyms.has(possessive[1])) return possessive[1] + possessive[2] + "s";
    return word[0] + word.slice(1).toLowerCase();
  });
}
