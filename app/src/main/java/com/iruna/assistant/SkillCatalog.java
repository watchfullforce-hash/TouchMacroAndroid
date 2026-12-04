package com.iruna.assistant;
import java.util.*;
/** Starter skill-name catalog. Source: https://irunawiki.com/guides/classes and /job pages.
 * Categories are assistant UI labels, not verified activation or unlock rules. */
final class SkillCatalog {
 static final String[] CLASSES={"Adventurer","Apprentice Warrior","Warrior","Apprentice Knight","Knight","Apprentice Paladin","Paladin","Apprentice Gladiator","Gladiator","Apprentice Beast Knight","Beast Knight","Apprentice Hunter","Hunter","Apprentice Assassin","Assassin","Apprentice Sniper","Sniper","Apprentice Summoner","Summoner","Apprentice Mage","Mage","Apprentice Cleric","Cleric","Apprentice Bishop","Bishop","Apprentice Monk","Monk","Apprentice Servant","Servant","Apprentice Wizard","Wizard","Apprentice Enchanter","Enchanter","Apprentice High Wizard","High Wizard","Apprentice Necromancer","Necromancer","Ninja","Samurai","Minstrel","Alchemist"};
 static final Map<String,String> PARENT=new HashMap<>();
 static final Map<String,String[]> DATA=new HashMap<>();
 static void add(String job,String parent,String attack,String buff,String heal){PARENT.put(job,parent);DATA.put(job,new String[]{attack,buff,heal});}
 static {
 add("Warrior","Adventurer","Slash","Protection","");
 add("Knight","Warrior","Hard Hit","Guard|Warcry","");
 add("Hunter","Warrior","Arrow Rain|Venom Attack","Evasion|Hawkeye|Serum|Impetus","");
 add("Mage","Adventurer","Mana Wave|Dark Blast","","Mini Heal");
 add("Wizard","Mage","Fire Lance|Ice Spear|Thunderbolt","","");
 add("Cleric","Mage","Holy Light","Bless","Heal");
 add("Paladin","Knight","Holy Thrust|Guardian","Devotion|Guard","");
 add("Gladiator","Knight","Astute","Cross Counter|Penetrate|Solid Skin","Regenerate");
 add("Beast Knight","Knight","Tyrant Edge|Impact Blow|Rapid Fang","Fear Howl","");
 add("Assassin","Hunter","Backstab|Deathblow","Invisible|Evasion","");
 add("Sniper","Hunter","Arrow Rain|Freeze Arrow|Sniping|Area Rain|Crossfire|Blind Arrow|Faint Arrow","Hawkeye|Fast Shot|Night Eye|Sense|Anesis|Anti Virus","");
 add("Summoner","Hunter","","Baby Wolf|Knight Colon","");
 add("Bishop","Cleric","Holy Light|Lichter|Nemesis","Priere|Sanctuary","Heal");
 add("Monk","Cleric","Bash|Rush","Chakra","Reactive Heal");
 add("Servant","Cleric","Broom Sweep|Aura Espada","Enrage|Soothe","");
 add("High Wizard","Wizard","Earthquake|Head Crush|Meteor Storm|Thunderbolt|Thor's Hammer|Blizzard|Earth Pike|Imperial Ray|Bandersnatch|Grigori|Zero Ray","Mana Stock|Mirage|Force Boost|Multi Cast","");
 add("Enchanter","Wizard","","Draw|Enchant Weapon|Magic Barrier|Stone Skin","");
 add("Necromancer","Wizard","Dark Javelin|Soul Crush|Death Cry","Bone Knight","");
 add("Ninja","Adventurer","Katon no Jutsu","Bunshin no Jutsu|Kyuseijutsu Yin|Kyuseijutsu Yang","");
 add("Samurai","Adventurer","Finishing Stroke|Shippu Jinrai","Absolute Clarity|Insight","");
 add("Minstrel","Adventurer","","Liberation Song|Sandstorm Song|Cleave Song","");
 add("Alchemist","Adventurer","Mana Bullet|Venom Bomb|Bloom Blizzard|Meteor Impact|Kill Throw|Blood Throw|Cursed Rain","","Throw Revita");
 }
 static String[] options(String job,int role){
 LinkedHashSet<String> out=new LinkedHashSet<>();out.add("Not selected");
 if(role==0)out.add("Normal Attack");if(role==2)out.add("Healing item");
 if(job.startsWith("Apprentice "))job=PARENT.getOrDefault(job.substring(11),"Adventurer");
 for(int i=0;job!=null&&i<6;i++,job=PARENT.get(job)){String[] rows=DATA.get(job);if(rows!=null&&!rows[role].isEmpty())Collections.addAll(out,rows[role].split("\\|"));}
 out.add("Other / manual shortcut");return out.toArray(new String[0]);
 }
 private SkillCatalog(){}
}
