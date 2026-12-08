/**
 * First names by gender, for guessing a lead's gender from their name (services/nameGender.ts,
 * owner decision 2026-12-08: name list only — no lead data leaves the platform).
 *
 * Written in any common spelling; the matcher folds spellings (Sreenivas = Srinivas, Deepika =
 * Dipika), and a spelling that folds onto both lists is treated as unknown. Names used for both
 * genders go in UNISEX so they never decide on their own.
 *
 * To fix a wrong guess for everyone, move the name to the right list (or to UNISEX).
 */

export const MALE = `
aakash aarav aaron abbas abdul abhay abhi abhijit abhilash abhimanyu abhinav abhiram abhishek abid abrar adarsh adil aditya adnan advait afroz agastya ahmed ajay ajit ajith ajmal akbar akhil akhilesh akram akshay alok altaf aman amar amarnath amit amitabh amjad amol anand anant ananth anil anirban anirudh ankit ankur anmol ansh anshul anuj anup anurag anwar arash arif arjun arnav arpit arshad arun arvind aryan asif ashfaq ashish ashok ashraf ashutosh ashwath ashwin aslam atul avinash ayaan ayush azad azhar
babu badri bala balaji balakrishna balaraju balu bharat bhanu bhargav bhaskar bhavesh bhupendra bhushan bilal bipin brijesh
chaitanya chandan chandrasekhar chandrashekar chetan chinmay chiranjeevi chirag
daniel darshan david dayanand deepak deepesh dev devansh devendra dhananjay dharma dharmendra dhanush dhaval dheeraj dhruv dilip dinesh dinkar divakar durgaprasad dushyant dwarak
eashwar ehsan eknath elango eshwar
faisal faiz farhan farooq feroz firoz francis
ganesh gangadhar gaurav gautam ghanshyam giri girish gopal gopi gopinath govind govinda gowtham gurpreet guru gurunath
habib hamid hanuman hanumantha haneef hardik hari haridas harikrishna harinath harish harsh harshad harshit harshvardhan hasan hemant hemanth himanshu hitesh hrithik hussain
ibrahim imran indrajit irfan ishaan ishwar ismail
jagadeesh jagadish jagan jagannath jai jaideep jaipal jalal jameel janardhan jashwanth jatin javed jawahar jayanth jayaram jayesh jeevan jignesh jitendra jithin john joseph junaid
kabir kailash kalyan kamal kamalesh kamlesh kannan kapil karan karthik karthikeya kartik kashyap kaushal kaushik kedar keshav ketan khalid kiranraj kishan kishore koushik krish krishna krishnamurthy kumar kunal
lakshman lalit lohith lokesh lokanath
madan madhav madhavan madhusudhan mahendra mahesh mahinder mahmood manav manish manjunath manmohan manoj mansoor mayank mithun mohammad mohammed mohan mohit mohsin mubarak mukesh mukund murali murugan mustafa
nadeem nagaraj nagarjuna nagendra nagesh nakul nandan nanda narasimha narayan narayana naresh narendra naseer naveen navneet nawaz nayan neeraj nikhil nilesh niranjan nirmal nishant nitesh nithin nitin nitish
om omkar omprakash
pankaj paramesh parameshwar paras parth parthasarathy pavan pawan peter phani piyush pradeep pradyumna prabhakar prabhu prabhat prahlad prajwal prakash pramod pranav pranay prasad prashant prashanth prateek pratik praveen pravin premkumar prithvi priyank puneet purushotham pushkar
qasim
raghav raghavendra raghu raghunath rahul rajan rajat rajeev rajendra rajesh rajinikanth rajiv rajkumar raju rakesh ram rama ramakrishna raman ramana ramesh ramu ranbir randhir ranjit rathnakar ravi ravindra ravikumar ravishankar rayudu rehan rishabh rishi ritesh rizwan rohan rohit roshan rudra rupesh
sachin sadashiv sagar sahil saif sairam sajid saket salim salman samarth sameer samir sampath sandeep sandip sangram sanjay sanjeev sankar santhosh santosh sarath saravanan sarvesh sathish satish satyam satyanarayana saurabh shabbir shahid shahrukh shailesh shakeel shankar sharad sharath shashank shekhar shiva shivam shivaji shivakumar shiv shoaib shravan shreyas shrikant shubham siddharth siddhartha siddiq sohail somesh sriharsha srikanth srinath srinivas sriram subash subhash subramanyam sudarshan sudheer sudhir sujith sukumar sumanth sumit sundar sunil suraj surendra suresh surya suryaprakash sushant swaroop
tanmay tariq tarun tejas thirumalesh tilak trilok tushar tukaram
uday udaykiran ujjwal umakant umesh upendra utkarsh uttam
vaibhav vamsi vamshi varun vasanth vasu vasudev venkat venkatesh venkateswara venu vicky vignesh vijay vijayakumar vikas vikram vimal vinay vineet vinod vipin vipul viraj virat vishal vishnu vishwanath vivek vyas
wasim waseem
yash yashwanth yatish yogesh yousuf yuvaraj yusuf
mallikarjuna rukshith srujan manohar hruday maheswara maheswar srivatsav veeraswamy subbu kasi likhiteswar irshad durganadh aashrith chakri raghuveer munirathnam viswanadham sanyasi zakriya raja subba nageswara venkateswara sreenu seenu ramesh kesava madhava
zafar zahid zaheer zakir zeeshan zubair
`;

export const FEMALE = `
aaradhya aarthi aarti aasha abha aditi afreen afsana aishwarya akanksha akhila akshara akshata alekhya alia alisha amala amani ambika amrita amulya anagha anamika anandi ananya anchal anisha anitha anita anjali anjana anju ankita annapurna anshika anu anupama anuradha anusha anushka aparna aradhana archana arpita aruna arundhati asha ashwitha asma ayesha
bhagya bhagyalakshmi bharathi bhargavi bhavana bhavani bhavya bindu bindhu bhumika
chaitra chandana chandini chandrika charitha charulatha charvi chhaya chitra
damini darshana deeksha deepa deepika deepthi devika devyani dhanalakshmi dhanya dharani dhriti disha divya divyasri dolly drishti durga
ekta esha eshwari
farah farheen farida fathima fatima
gauri gayathri gayatri geeta geetha geethanjali gowri gunjan
haritha harini harshitha heena hema hemalatha hemamalini himabindu hiral
indira indu ishani ishita ishwarya
jahnavi janaki janani jasmine jaya jayalakshmi jayanthi jayasree jhansi jyothi jyoti
kajal kalpana kalyani kamala kamakshi kanaka kanchan kanika kavitha kavita kavya keerthi keerthana khushboo khushi komal kousalya kranthi kripa kriti kritika kusuma
lakshmi lalitha lata latha lavanya laxmi leela leena lekha likhitha lohitha
madhavi madhu madhumita madhuri mahalakshmi mahima maithili malathi malini mamata mamatha mamta manasa manisha manjula mansi maya meena meenakshi megha meghana mehak monica monika mounika mridula mrunalini mukta
nagalakshmi nagamani nalini namrata namratha nandini nandita naseema navya neela neelam neelima neha nidhi niharika nikita nikitha nilima nirmala nisha nithya nivedita nivetha
padma padmaja padmavathi pallavi pankhuri parvathi parveen pavani pavithra payal pooja poonam poornima prachi pragathi pragati pragna pranathi pranitha prathyusha preethi preeti prema prerna prisha priya priyadarshini priyanka pushpa
rachana rachna radha radhika ragini rajeshwari rajitha rakhi ramya rani ranjani ranjitha rashmi rati rekha renu renuka revathi reshma riddhi rinki ritu riya roja roopa rubina ruchi ruchitha rukmini rupa rupali
sabitha sadhana sahana sahithi sakshi saloni samantha samatha sameera sandhya sangeetha sangeeta sanjana santhoshi saranya sarala sarita saritha saroja sarojini saraswathi sasikala savitha savitri seema shabana shailaja shalini shanthi shanti sharada sharmila shilpa shirisha shobha shraddha shravani shreya shruthi shruti shubha shwetha shweta simran sindhu sirisha sita sneha snehalatha sonal sonali sonia soumya sowmya sravani sravya sreeja sridevi srilatha srividya stuti subhashini suchitra sudha sudharani sujatha sukanya sulochana suma sumathi sunanda sunitha sunita supriya surekha sushma swapna swarna swathi swati
tabassum tanuja tanvi tanya tejaswini tejasvi thanuja trisha tulasi
udaya ujwala uma urmila usha
vaishali vaishnavi vandana varalakshmi varsha vasantha vasudha vasundhara vedha vennela vidya vijayalakshmi vimala vineetha vinitha vrinda
yamini yamuna yashoda yashaswini yogitha
harika nageswari sushma chinmayee sounika asritha sravanthi monisha mythri sannidhi reshmitha swapna sravya hasini varshini manvitha harshini deekshitha lasya vyshnavi navyasri tejaswi
zainab zara zarina zoya
`;

/** Used for both genders (or too often to call): never decides on its own. */
export const UNISEX = `
sai kiran shashi sasi suman prasanna teja harsha chandra manju bala satya naga sri shri sree jaya
santu sonu monu bunny chinnu lucky happy honey bobby guddu babli preet ashwini rajini sunny
lalli kirti
`;

/**
 * Parts of a compound name that lean one way but are routinely combined with a name of the other
 * gender (Venkata Lakshmi, Lakshmi Narayana, Rama Devi). They count only when nothing stronger is
 * in the name, and then the LAST of them wins — the usual order in Telugu and Tamil names.
 */
export const WEAK_MALE = `venkata rama siva surya hari krishna ravi`;
export const WEAK_FEMALE = `lakshmi laxmi durga sita uma`;

/** Words in a full name that settle it: Kiran Kumar, Rama Devi, Simran Kaur, Mrs. */
export const MARKER_MALE = `kumar singh mohammed mohammad mohd`;
export const MARKER_FEMALE = `kumari devi kaur bai begum bibi khatun bano mrs miss smt`;
