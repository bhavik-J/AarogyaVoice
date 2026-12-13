// Disease directory: the conditions patients in India actually name, with the ways they say them.
// One line per condition:  English name (saved, shown to the doctor) | Hindi name | spoken forms, comma-separated.
// Spoken forms cover English, Hinglish, Devanagari (as Sarvam or Chrome write it), abbreviations and common
// mishearings. Matching is by sound (src/core/diseases.ts), so close spellings need not all be listed.
// Order matters only for display; longer spoken forms win over shorter ones ("low bp" before "bp").
export const DISEASES = `
Diabetes | शुगर (डायबिटीज़) | diabetes, diabetic, diabeties, diabetis, dibetes, daibetes, dibitis, dibetis, diabitis, dayabitis, dayabetes, diabetese, sugar, shugar, suger, shuger, sugr, sugar ki bimari, sugar problem, high sugar, sugar badha hua, sugar zyada, madhumeh, madhumay, prameh, डायबिटीज, डायबिटीज़, डायबटीज, शुगर, मधुमेह, शक्कर की बीमारी
Type 1 Diabetes | टाइप 1 डायबिटीज़ | type 1 diabetes, type one diabetes, type 1 sugar, juvenile diabetes, t1dm, insulin dependent diabetes
Type 2 Diabetes | टाइप 2 डायबिटीज़ | type 2 diabetes, type two diabetes, type 2 sugar, t2dm, dm type 2, dm 2
Prediabetes | प्री-डायबिटीज़ | prediabetes, pre diabetes, prediabetic, borderline sugar, borderline diabetes
Gestational diabetes | गर्भावस्था की शुगर | gestational diabetes, pregnancy sugar, pregnancy mein sugar, pregnancy wali sugar
Low blood sugar (hypoglycaemia) | शुगर कम होना | low sugar, sugar low, sugar kam, sugar kam ho jati, sugar gir jati, hypoglycemia, hypoglycaemia, hypo
Hypothyroidism | थायराइड (कम) | hypothyroid, hypothyroidism, hypo thyroid, low thyroid, thyroid low, thyroid kam, underactive thyroid, हाइपोथायराइड
Hyperthyroidism | थायराइड (ज़्यादा) | hyperthyroid, hyperthyroidism, hyper thyroid, high thyroid, thyroid high, thyroid zyada, overactive thyroid, graves disease
Thyroid disorder | थायराइड | thyroid, thairoid, thyroyd, thyriod, thyrod, thayroid, thyraid, tiroid, thyroid problem, thyroid ki bimari, थायराइड, थाइरॉइड, थायरॉइड, थायरायड
Goitre | घेंघा | goitre, goiter, ghengha, ghengha, ghegha, gala phoolna, घेंघा
High cholesterol | कोलेस्ट्रॉल | cholesterol, high cholesterol, colestrol, kolestrol, cholestrol, kolestral, colestral, cholesterol badha hua, lipid, high lipids, dyslipidemia, hyperlipidemia, triglycerides, कोलेस्ट्रॉल, कोलेस्ट्रोल, कोलेस्ट्राल
Obesity | मोटापा | obesity, obese, motapa, overweight, wajan zyada, वज़न ज़्यादा, मोटापा
PCOS / PCOD | पीसीओडी | pcos, pcod, p c o s, p c o d, polycystic ovary, polycystic ovaries, polycystic ovarian syndrome, पीसीओडी, पीसीओएस
High uric acid (gout) | यूरिक एसिड | gout, uric acid, high uric acid, yuric acid, uric acid badha hua, यूरिक एसिड
Vitamin D deficiency | विटामिन डी की कमी | vitamin d deficiency, vitamin d ki kami, vitamin d kam, low vitamin d, vit d deficiency
Vitamin B12 deficiency | विटामिन B12 की कमी | b12 deficiency, vitamin b12 deficiency, b12 ki kami, b 12 ki kami, b12 kam, low b12
Osteoporosis | हड्डियों की कमज़ोरी | osteoporosis, osteoporosys, osteopenia, haddi kamzor, haddiyan kamzor, haddiyon ki kamzori, weak bones, calcium ki kami
High blood pressure | हाई BP | bp, b p, b.p, high bp, hai bp, bp high, blood pressure, high blood pressure, hypertension, hyper tension, hypertention, haipertension, htn, pressure, high pressure, bp ki bimari, bp problem, bp ki problem, raktchap, uchch raktchap, बीपी, बी पी, ब्लड प्रेशर, हाई बीपी, रक्तचाप, उच्च रक्तचाप
Low blood pressure | लो BP | low bp, lo bp, bp low, bp kam, low blood pressure, hypotension, low pressure, लो बीपी, बीपी कम
Heart disease | दिल की बीमारी | heart disease, heart problem, heart ki bimari, heart ki problem, dil ki bimari, dil ka rog, dil ki problem, hriday rog, cardiac problem, heart patient, दिल की बीमारी, हृदय रोग, हार्ट की बीमारी
Coronary artery disease | दिल की नसों में रुकावट | coronary artery disease, cad, ischemic heart disease, ischaemic heart disease, angina, heart blockage, dil mein blockage, nason mein blockage, blockage, stent, stent pada, stent laga, angioplasty, bypass surgery, heart bypass
Heart attack (in the past) | पहले दिल का दौरा | heart attack, hart attack, myocardial infarction, dil ka daura, dil ka dora, हार्ट अटैक, दिल का दौरा
Heart failure | हार्ट फ़ेल्योर | heart failure, weak heart, heart kamzor, dil kamzor, chf, congestive heart failure, low ejection fraction
Irregular heartbeat (arrhythmia) | अनियमित धड़कन | arrhythmia, arrythmia, irregular heartbeat, irregular heart beat, atrial fibrillation, afib, a fib, dhadkan ki bimari
Heart valve disease | दिल के वाल्व की बीमारी | valve disease, heart valve, valve problem, rheumatic heart disease, rhd, mitral stenosis
Stroke (in the past) | लकवा / स्ट्रोक | stroke, brain stroke, brain attack, paralysis, paralysis attack, lakwa, lakva, lakawa, laqwa, falij, faalij, लकवा, फालिज, फ़ालिज, स्ट्रोक, पैरालिसिस
Varicose veins | नसों का फूलना | varicose veins, varicose vein, varicose, nase phooli, nason ka phoolna
Deep vein thrombosis | पैर में खून का थक्का | dvt, d v t, deep vein thrombosis, blood clot in leg, pair mein clot
Asthma | दमा | asthma, asthama, asma, ashtma, astma, asthmaa, dama, damma, saans ki bimari, saans ka rog, saans ki problem, wheezing, दमा, अस्थमा
COPD | सीओपीडी | copd, c o p d, chronic bronchitis, emphysema, सीओपीडी
Tuberculosis | टीबी | tb, t b, tibi, teebee, tuberculosis, tuberclosis, tuberculoses, tubercolosis, tubarculosis, kshay rog, kshayrog, tapedik, tapdik, टीबी, टी बी, क्षय रोग, तपेदिक
Bronchitis | ब्रोंकाइटिस | bronchitis, bronkaitis, ब्रोंकाइटिस
Pneumonia | निमोनिया | pneumonia, numonia, nimonia, neumonia, pnemonia, निमोनिया
Sinusitis | साइनस | sinus, sinusitis, sainas, sinus problem, साइनस
Allergy | एलर्जी | allergy, alergy, allergies, elarji, allergic, एलर्जी
Allergic rhinitis | नाक की एलर्जी | allergic rhinitis, hay fever, naak ki allergy, dust allergy, dhool ki allergy
Sleep apnoea | नींद में साँस रुकना | sleep apnea, sleep apnoea, osa, snoring problem, kharrate ki bimari
COVID-19 (in the past) | कोविड | covid, covid 19, corona, coronavirus, कोरोना, कोविड
Acidity (GERD) | एसिडिटी | acidity, aciditi, gas, gas ki problem, gerd, acid reflux, reflux, heartburn, khatti dakar, एसिडिटी, गैस
Peptic ulcer | अल्सर | ulcer, peptic ulcer, stomach ulcer, pet ka ulcer, gastric ulcer, अल्सर
Irritable bowel syndrome | आईबीएस | ibs, i b s, irritable bowel, irritable bowel syndrome
Chronic constipation | कब्ज़ | constipation, kabz, kabj, qabz, kabzi, kabziyat, kabjiyat, कब्ज, कब्ज़
Piles | बवासीर | piles, pile, haemorrhoids, hemorrhoids, bawasir, bavasir, bawaseer, बवासीर
Anal fissure | फ़िशर | fissure, anal fissure, फिशर
Fistula | भगंदर | fistula, bhagandar, भगंदर
Hernia | हर्निया | hernia, harniya, harnia, हर्निया
Fatty liver | फैटी लिवर | fatty liver, fatty liver disease, liver mein charbi, फैटी लिवर
Liver disease | लिवर की बीमारी | liver disease, liver problem, liver ki bimari, liver kharab, jigar ki bimari, लिवर की बीमारी
Cirrhosis | सिरोसिस | cirrhosis, sirosis, sirrosis, liver cirrhosis, सिरोसिस
Hepatitis B | हेपेटाइटिस बी | hepatitis b, hep b, hepatitis b positive, hbsag positive, हेपेटाइटिस बी
Hepatitis C | हेपेटाइटिस सी | hepatitis c, hep c, hepatitis c positive, हेपेटाइटिस सी
Jaundice | पीलिया | jaundice, jondis, jaundis, joindis, jaundise, piliya, peeliya, pilia, kamla, पीलिया
Gallstones | पित्त की पथरी | gallstones, gallstone, gall stone, gallbladder stone, pitte ki pathri, pitt ki pathri, pittashay ki pathri, पित्ते की पथरी, पित्त की पथरी
Pancreatitis | पैंक्रियाटाइटिस | pancreatitis, pancreas problem
Celiac disease | सीलिएक | celiac, coeliac, celiac disease, gluten allergy
Ulcerative colitis | अल्सरेटिव कोलाइटिस | ulcerative colitis, colitis
Crohn's disease | क्रोन रोग | crohns disease, crohns, crohn disease
Typhoid | टाइफ़ाइड | typhoid, taifaid, taiphaid, motijhara, mohtijhara, मोतीझरा, टाइफाइड
Malaria | मलेरिया | malaria, maleria, malariya, मलेरिया
Dengue | डेंगू | dengue, dengu, dengi, डेंगू
Chikungunya | चिकनगुनिया | chikungunya, chikangunia, chikungunia, चिकनगुनिया
Chronic kidney disease | किडनी की बीमारी | kidney disease, kidney problem, kidney ki bimari, kidney ki problem, kidney kharab, kidney failure, kidney weak, kidney kamzor, ckd, c k d, chronic kidney disease, gurde ki bimari, किडनी की बीमारी, गुर्दे की बीमारी
Kidney stones | पथरी | kidney stone, kidney stones, stone, stone problem, pathri, pathari, patthari, gurde ki pathri, kidney mein pathri, पथरी
Urinary tract infection | पेशाब का इन्फ़ेक्शन | uti, u t i, urine infection, urinary infection, peshab ka infection, peshab mein infection, peshab mein jalan
Enlarged prostate | प्रोस्टेट बढ़ना | prostate, enlarged prostate, bph, prostate badha hua, prostate ki problem, प्रोस्टेट
On dialysis | डायलिसिस | dialysis, dialisis, dayalisis, डायलिसिस
Arthritis | गठिया | arthritis, arthiritis, athritis, arthraitis, artharitis, arthritus, gathiya, gathia, gathiya baat, jodon ka dard, joint pain, joints pain, गठिया
Osteoarthritis | घुटनों का गठिया | osteoarthritis, knee arthritis, ghutno ka dard, ghutne ka dard, ghutnon ka dard, knee pain, घुटनों का दर्द
Rheumatoid arthritis | रूमेटाइड आर्थराइटिस | rheumatoid arthritis, rheumatoid, ra factor positive, amavat
Chronic back pain | कमर दर्द | back pain, kamar dard, kamar ka dard, slip disc, slipped disc, sciatica, कमर दर्द
Cervical spondylosis | सर्वाइकल | cervical, cervical spondylosis, spondylosis, spondylitis, gardan dard, gardan ka dard, सर्वाइकल
Frozen shoulder | फ़्रोज़न शोल्डर | frozen shoulder, kandhe ka dard
Epilepsy | मिर्गी | epilepsy, epilepsi, epilapsy, fits, fit aate hain, seizures, seizure, mirgi, mirgee, mirgi ke daure, मिर्गी, दौरे
Migraine | माइग्रेन | migraine, migrane, maigrain, maigren, migren, migraine headache, aadhasisi, adhasisi, aadha sir dard, माइग्रेन
Parkinson's disease | पार्किंसन | parkinsons, parkinson, parkinsons disease, kampan rog, haath kaanpna, पार्किंसन
Dementia | भूलने की बीमारी | dementia, alzheimers, alzheimer, alzheimers disease, bhoolne ki bimari, yaaddasht kamzor, याददाश्त कमज़ोर
Neuropathy | नसों की कमज़ोरी | neuropathy, diabetic neuropathy, nerve problem, nason ki kamzori, nerve weakness
Vertigo | चक्कर की बीमारी | vertigo, chakkar ki bimari, chakkar ki problem, वर्टिगो
Depression | डिप्रेशन | depression, depressed, avsad, mann udaas rehta, डिप्रेशन, अवसाद
Anxiety | घबराहट की बीमारी | anxiety, anxiety disorder, ghabrahat ki bimari, panic attacks, panic disorder, एंग्ज़ायटी
Insomnia | नींद न आना | insomnia, neend na aana, neend nahi aati, neend ki problem, neend ki bimari, anidra, अनिद्रा
Bipolar disorder | बाइपोलर | bipolar, bipolar disorder
Schizophrenia | सिज़ोफ़्रेनिया | schizophrenia, sizofrenia
Cataract | मोतियाबिंद | cataract, catract, motiyabind, motiabind, motia, motiya, मोतियाबिंद
Glaucoma | काला मोतिया | glaucoma, glucoma, kala motia, kala motiya, काला मोतिया
Diabetic retinopathy | आँख के परदे की शुगर से बीमारी | retinopathy, diabetic retinopathy, aankh ke parde ki bimari
Hearing loss | कम सुनाई देना | hearing loss, kam sunai deta, kam sunai dena, behrapan, बहरापन
Psoriasis | सोरायसिस | psoriasis, soriasis, sorayasis, psorisis, सोरायसिस
Eczema | एक्ज़िमा | eczema, ekzima, exema, एक्जिमा
Vitiligo | सफ़ेद दाग | vitiligo, safed daag, safed dag, leucoderma, सफेद दाग
Fungal infection | दाद | fungal infection, ringworm, daad, दाद
Anaemia | खून की कमी | anemia, anaemia, anemic, aneemia, enemia, khoon ki kami, khun ki kami, blood ki kami, hemoglobin kam, haemoglobin kam, hb kam, low hemoglobin, खून की कमी
Thalassaemia | थैलेसीमिया | thalassemia, thalassaemia, thalesemia, थैलेसीमिया
Sickle cell disease | सिकल सेल | sickle cell, sickle cell disease, sickle cell anemia
HIV | एचआईवी | hiv, h i v, aids, hiv positive, एचआईवी
Cancer | कैंसर | cancer, kansar, kainsar, कैंसर
Tumour (type not known) | गाँठ | tumour, tumor, gaanth, ganth, lump, गाँठ, गांठ
Breast cancer | स्तन कैंसर | breast cancer
Mouth cancer | मुँह का कैंसर | mouth cancer, oral cancer, munh ka cancer
Lung cancer | फेफड़ों का कैंसर | lung cancer, fefdon ka cancer
Blood cancer (leukaemia) | ब्लड कैंसर | blood cancer, leukemia, leukaemia
Leprosy | कुष्ठ रोग | leprosy, kusht rog, kusth rog, kodh, कुष्ठ रोग
Uterine fibroids | रसौली | fibroid, fibroids, uterine fibroids, rasoli, bachchedani mein gaanth, रसौली
Endometriosis | एंडोमेट्रियोसिस | endometriosis
Menopause | मेनोपॉज़ | menopause, mahavari band, periods band, मेनोपॉज
Pregnancy | गर्भावस्था | pregnant, pregnancy, garbhvati, garbhavastha, गर्भवती, गर्भावस्था
Lupus (SLE) | ल्यूपस | lupus, sle
Ankylosing spondylitis | एंकिलॉज़िंग स्पॉन्डिलाइटिस | ankylosing spondylitis
Multiple sclerosis | मल्टीपल स्क्लेरोसिस | multiple sclerosis
`
