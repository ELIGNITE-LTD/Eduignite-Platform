/**
 * Cameroon's administrative map: the 10 regions, their divisions (départements)
 * and sub-divisions (arrondissements). `value` is the region's official name as
 * EduIgnite stores it on a school (see School.region in the backend); `en` and
 * `fr` are what people read.
 */
export type CameroonRegion = {
  value: string;
  en: string;
  fr: string;
  divisions: Record<string, string[]>;
};

export const CAMEROON_REGIONS: CameroonRegion[] = [
  {
    value: "Adamaoua", en: "Adamawa", fr: "Adamaoua",
    divisions: {
      "Djérem": ["Ngaoundal", "Tibati"],
      "Faro-et-Déo": ["Galim-Tignère", "Kontcha", "Mayo-Baléo", "Tignère"],
      "Mayo-Banyo": ["Bankim", "Banyo", "Mayo-Darlé"],
      "Mbéré": ["Dir", "Djohong", "Meiganga", "Ngaoui"],
      "Vina": ["Belel", "Martap", "Mbé", "Nganha", "Ngaoundéré I", "Ngaoundéré II", "Ngaoundéré III", "Nyambaka"],
    },
  },
  {
    value: "Centre", en: "Centre", fr: "Centre",
    divisions: {
      "Haute-Sanaga": ["Bibey", "Lembe-Yezoum", "Mbandjock", "Minta", "Nanga-Eboko", "Nkoteng", "Nsem"],
      "Lekié": ["Batchenga", "Ebebda", "Elig-Mfomo", "Evodoula", "Lobo", "Monatélé", "Obala", "Okola", "Sa'a"],
      "Mbam-et-Inoubou": ["Bafia", "Bokito", "Deuk", "Kiiki", "Kon-Yambetta", "Makénéné", "Ndikiniméki", "Nitoukou", "Ombessa"],
      "Mbam-et-Kim": ["Mbangassina", "Ngambé-Tikar", "Ngoro", "Ntui", "Yoko"],
      "Mefou-et-Afamba": ["Afanloum", "Awaé", "Edzendouan", "Esse", "Mfou", "Nkolafamba", "Olanguina", "Soa"],
      "Mefou-et-Akono": ["Akono", "Bikok", "Mbankomo", "Ngoumou"],
      "Mfoundi": ["Yaoundé I", "Yaoundé II", "Yaoundé III", "Yaoundé IV", "Yaoundé V", "Yaoundé VI", "Yaoundé VII"],
      "Nyong-et-Kéllé": ["Biyouha", "Bondjock", "Bot-Makak", "Dibang", "Éséka", "Makak", "Matomb", "Messondo", "Ngog-Mapubi", "Nguibassal"],
      "Nyong-et-Mfoumou": ["Akonolinga", "Ayos", "Endom", "Kobdombo", "Mengang"],
      "Nyong-et-So'o": ["Akoeman", "Dzeng", "Mbalmayo", "Mengueme", "Ngomedzap", "Nkolmetet"],
    },
  },
  {
    value: "Est", en: "East", fr: "Est",
    divisions: {
      "Boumba-et-Ngoko": ["Gari-Gombo", "Moloundou", "Salapoumbé", "Yokadouma"],
      "Haut-Nyong": ["Abong-Mbang", "Angossas", "Atok", "Dimako", "Doumaintang", "Doumé", "Lomié", "Mboma", "Messamena", "Messok", "Mindourou", "Ngoyla", "Nguélémendouka", "Somalomo"],
      "Kadey": ["Batouri", "Kentzou", "Ketté", "Mbang", "Ndelele", "Nguelebok", "Ouli"],
      "Lom-et-Djérem": ["Bélabo", "Bertoua I", "Bertoua II", "Bétaré-Oya", "Diang", "Garoua-Boulaï", "Mandjou", "Ngoura"],
    },
  },
  {
    value: "Extrême-Nord", en: "Far North", fr: "Extrême-Nord",
    divisions: {
      "Diamaré": ["Bogo", "Dargala", "Gazawa", "Maroua I", "Maroua II", "Maroua III", "Méri", "Ndoukoula", "Petté"],
      "Logone-et-Chari": ["Blangoua", "Darak", "Fotokol", "Goulfey", "Hile-Alifa", "Kousséri", "Logone-Birni", "Makary", "Waza", "Zina"],
      "Mayo-Danay": ["Datcheka", "Gobo", "Guémé", "Guéré", "Kai-Kai", "Kalfou", "Kar-Hay", "Maga", "Tchatibali", "Wina", "Yagoua"],
      "Mayo-Kani": ["Dziguilao", "Guidiguis", "Kaélé", "Mindif", "Moulvoudaye", "Moutourwa", "Touloum"],
      "Mayo-Sava": ["Kolofata", "Mora", "Tokombéré"],
      "Mayo-Tsanaga": ["Bourrha", "Hina", "Koza", "Mayo-Moskota", "Mogodé", "Mokolo", "Souledé-Roua"],
    },
  },
  {
    value: "Littoral", en: "Littoral", fr: "Littoral",
    divisions: {
      "Moungo": ["Baré-Bakem", "Bonaléa", "Dibombari", "Ebone", "Loum", "Manjo", "Mbanga", "Melong", "Mombo", "Njombé-Penja", "Nkongsamba I", "Nkongsamba II", "Nkongsamba III"],
      "Nkam": ["Nkondjock", "Nord-Makombé", "Yabassi", "Yingui"],
      "Sanaga-Maritime": ["Dibamba", "Dizangué", "Édéa I", "Édéa II", "Massock-Songloulou", "Mouanko", "Ndom", "Ngambé", "Ngwei", "Nyanon", "Pouma"],
      "Wouri": ["Douala I", "Douala II", "Douala III", "Douala IV", "Douala V", "Douala VI"],
    },
  },
  {
    value: "Nord", en: "North", fr: "Nord",
    divisions: {
      "Bénoué": ["Barndaké", "Bashéo", "Bibemi", "Dembo", "Demsa", "Garoua I", "Garoua II", "Garoua III", "Lagdo", "Mayo-Hourna", "Ngong", "Pitoa", "Touroua"],
      "Faro": ["Beka", "Poli"],
      "Mayo-Louti": ["Figuil", "Guider", "Mayo-Oulo"],
      "Mayo-Rey": ["Madingring", "Rey-Bouba", "Tcholliré", "Touboro"],
    },
  },
  {
    value: "Nord-Ouest", en: "North West", fr: "Nord-Ouest",
    divisions: {
      "Boyo": ["Belo", "Bum", "Fundong", "Njinikom"],
      "Bui": ["Elak-Oku", "Jakiri", "Kumbo", "Mbiame", "Nkum", "Noni"],
      "Donga-Mantung": ["Ako", "Misaje", "Ndu", "Nkambé", "Nwa"],
      "Menchum": ["Benakuma", "Fungom", "Furu-Awa", "Wum"],
      "Mezam": ["Bafut", "Bali", "Bamenda I", "Bamenda II", "Bamenda III", "Santa", "Tubah"],
      "Momo": ["Andek", "Batibo", "Mbengwi", "Njikwa", "Widikum-Boffe"],
      "Ngo-Ketunjia": ["Babessi", "Balikumbat", "Ndop"],
    },
  },
  {
    value: "Ouest", en: "West", fr: "Ouest",
    divisions: {
      "Bamboutos": ["Babadjou", "Batcham", "Galim", "Mbouda"],
      "Haut-Nkam": ["Bafang", "Bakou", "Bana", "Bandja", "Banka", "Banwa", "Kékem"],
      "Hauts-Plateaux": ["Baham", "Bamendjou", "Bangou", "Batié"],
      "Koung-Khi": ["Bayangam", "Demdeng", "Poumo"],
      "Menoua": ["Dschang", "Fokoué", "Fongo-Tongo", "Nkong-Ni", "Penka-Michel", "Santchou"],
      "Mifi": ["Bafoussam I", "Bafoussam II", "Bafoussam III"],
      "Ndé": ["Bangangté", "Bassamba", "Bazou", "Tonga"],
      "Noun": ["Bangourain", "Foumban", "Foumbot", "Kouoptamo", "Koutaba", "Magba", "Malantouen", "Massangam", "Njimom"],
    },
  },
  {
    value: "Sud", en: "South", fr: "Sud",
    divisions: {
      "Dja-et-Lobo": ["Bengbis", "Djoum", "Meyomessala", "Meyomessi", "Mintom", "Oveng", "Sangmélima", "Zoétélé"],
      "Mvila": ["Biwong-Bane", "Biwong-Bulu", "Ebolowa I", "Ebolowa II", "Efoulan", "Mengong", "Mvangan", "Ngoulemakong"],
      "Océan": ["Akom II", "Bipindi", "Campo", "Kribi I", "Kribi II", "Lokoundjé", "Lolodorf", "Mvengué", "Niété"],
      "Vallée-du-Ntem": ["Ambam", "Kyé-Ossi", "Ma'an", "Olamzé"],
    },
  },
  {
    value: "Sud-Ouest", en: "South West", fr: "Sud-Ouest",
    divisions: {
      "Fako": ["Buea", "Idenau", "Limbe I", "Limbe II", "Limbe III", "Muyuka", "Tiko"],
      "Koupé-Manengouba": ["Bangem", "Nguti", "Tombel"],
      "Lebialem": ["Alou", "Fontem", "Wabane"],
      "Manyu": ["Akwaya", "Eyumojock", "Mamfe", "Upper Bayang"],
      "Meme": ["Konye", "Kumba I", "Kumba II", "Kumba III", "Mbonge"],
      "Ndian": ["Bamusso", "Dikome-Balue", "Ekondo-Titi", "Idabato", "Isanguele", "Kombo-Abedimo", "Kombo-Itindi", "Mundemba", "Toko"],
    },
  },
];

export function findRegion(value: string): CameroonRegion | undefined {
  return CAMEROON_REGIONS.find((region) => region.value === value);
}
