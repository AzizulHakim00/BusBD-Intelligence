package com.busbd.intelligence.service;

import java.text.Normalizer;
import java.time.LocalDate;
import java.util.Locale;
import java.util.Map;

/** Input normalization for the same places written in Bangla or common English spellings. */
public final class TravelNames {
  private static final Map<String, String> CITIES =
      Map.ofEntries(
          Map.entry("ঢাকা", "Dhaka"),
          Map.entry("dacca", "Dhaka"),
          Map.entry("dhakacity", "Dhaka"),
          Map.entry("চট্টগ্রাম", "Chattogram"),
          Map.entry("চট্রগ্রাম", "Chattogram"),
          Map.entry("chittagong", "Chattogram"),
          Map.entry("chattagram", "Chattogram"),
          Map.entry("কক্সবাজার", "Cox's Bazar"),
          Map.entry("কক্সেসবাজার", "Cox's Bazar"),
          Map.entry("coxsbazar", "Cox's Bazar"),
          Map.entry("coxbazar", "Cox's Bazar"),
          Map.entry("সিলেট", "Sylhet"),
          Map.entry("রাজশাহী", "Rajshahi"),
          Map.entry("খুলনা", "Khulna"),
          Map.entry("বরিশাল", "Barishal"),
          Map.entry("barisal", "Barishal"),
          Map.entry("রংপুর", "Rangpur"),
          Map.entry("কুমিল্লা", "Cumilla"),
          Map.entry("comilla", "Cumilla"),
          Map.entry("ফেনী", "Feni"),
          Map.entry("বগুড়া", "Bogura"),
          Map.entry("bogra", "Bogura"),
          Map.entry("ময়মনসিংহ", "Mymensingh"),
          Map.entry("যশোর", "Jashore"),
          Map.entry("jessore", "Jashore"));

  private TravelNames() {}

  public static String city(String input) {
    String value = input == null ? "" : Normalizer.normalize(input, Normalizer.Form.NFC).strip();
    String key = value.toLowerCase(Locale.ROOT).replaceAll("[\\s'’.-]", "");
    return CITIES.getOrDefault(key, value);
  }

  public static LocalDate date(String input) {
    StringBuilder normalized = new StringBuilder();
    input
        .strip()
        .codePoints()
        .forEach(
            code -> {
              int digit = Character.digit(code, 10);
              if (digit >= 0) normalized.append(digit);
              else normalized.appendCodePoint(code);
            });
    return LocalDate.parse(normalized);
  }
}
