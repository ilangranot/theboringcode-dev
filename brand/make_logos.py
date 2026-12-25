"""Generate The Boring Code Dev logo set.
usage: python make_logos.py            (needs Pillow + numpy)
SDR PNGs -> logo/ ; HDR "brighter than white" versions -> logo/hdr/
HDR trick: pixels are re-encoded as PQ (SMPTE ST 2084) luminance and the file is tagged with a
Rec.2100 PQ ICC profile (exported from macOS CoreGraphics), so color-managed viewers on HDR screens
(iPhone, MacBook, Chrome/Safari) render the white text above normal UI white."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFont

BRAND_DIR_STRING = os.path.dirname(os.path.abspath(__file__))
SDR_LOGO_DIR_STRING = os.path.join(BRAND_DIR_STRING, "logo")
HDR_LOGO_DIR_STRING = os.path.join(SDR_LOGO_DIR_STRING, "hdr")
os.makedirs(HDR_LOGO_DIR_STRING, exist_ok=True)
FONT_FILE_STRING = os.path.join(BRAND_DIR_STRING, "fonts", "JetBrainsMonoNL-Bold.ttf")
HDR_ICC_PROFILE_BYTES = open(os.path.join(BRAND_DIR_STRING, "rec2100-pq.icc"), "rb").read()
LOGO_LINE_LIST = ["THE", "BORING", "CODE", ">DEV"]
CURSOR_COLUMN_INTEGER = 5            # ">DEV" + space, then block cursor -> 6 cells, same as BORING
COLUMN_COUNT_INTEGER = 6
BACKGROUND_GRAY_INTEGER = 17         # #111111
SDR_WHITE_NITS_INTEGER = 203         # BT.2408 reference white
GLOW_NITS_INTEGER = 1000             # peak for the text in HDR versions
MASTER_SIZE_PIXEL_INTEGER = 2048     # master render size


def get_text_metrics_tuple(font_size_integer):
    logo_font = ImageFont.truetype(FONT_FILE_STRING, font_size_integer)
    column_width_float = logo_font.getlength("M")
    capital_height_integer = logo_font.getbbox("H")[3] - logo_font.getbbox("H")[1]
    line_gap_integer = round(font_size_integer * 0.30)
    text_width_float = column_width_float * COLUMN_COUNT_INTEGER
    text_height_integer = capital_height_integer * len(LOGO_LINE_LIST) + line_gap_integer * (len(LOGO_LINE_LIST) - 1)
    return logo_font, column_width_float, capital_height_integer, line_gap_integer, text_width_float, text_height_integer


def get_fitting_font_size_integer(max_width_float, max_height_float, circle_radius_float=None):
    fitting_size_integer, too_large_size_integer = 4, 2000
    while too_large_size_integer - fitting_size_integer > 1:
        middle_size_integer = (fitting_size_integer + too_large_size_integer) // 2
        *_, text_width_float, text_height_integer = get_text_metrics_tuple(middle_size_integer)
        text_radius_float = ((text_width_float/2)**2 + (text_height_integer/2)**2) ** .5
        is_size_fitting = (text_width_float <= max_width_float and text_height_integer <= max_height_float
                           and (not circle_radius_float or text_radius_float <= circle_radius_float))
        if is_size_fitting:
            fitting_size_integer = middle_size_integer
        else:
            too_large_size_integer = middle_size_integer
    return fitting_size_integer


def get_text_mask_image(canvas_width_integer, canvas_height_integer, font_size_integer):
    """Coverage mask (0..255) of the left-aligned block, centered in the canvas."""
    text_mask_image = Image.new("L", (canvas_width_integer, canvas_height_integer), 0)
    text_mask_draw = ImageDraw.Draw(text_mask_image)
    logo_font, column_width_float, capital_height_integer, line_gap_integer, text_width_float, text_height_integer = get_text_metrics_tuple(font_size_integer)
    text_left_float, text_top_float = (canvas_width_integer - text_width_float) / 2, (canvas_height_integer - text_height_integer) / 2
    capital_top_integer = logo_font.getbbox("H")[1]
    for line_index_integer, line_string in enumerate(LOGO_LINE_LIST):
        line_top_float = text_top_float + line_index_integer * (capital_height_integer + line_gap_integer)
        for column_index_integer, character_string in enumerate(line_string):       # place per cell so columns line up exactly
            character_left_float = text_left_float + column_index_integer * column_width_float
            text_mask_draw.text((character_left_float, line_top_float - capital_top_integer), character_string, font=logo_font, fill=255)
    cursor_top_float = text_top_float + (len(LOGO_LINE_LIST) - 1) * (capital_height_integer + line_gap_integer)
    cursor_left_float = text_left_float + CURSOR_COLUMN_INTEGER * column_width_float + column_width_float * 0.08
    cursor_right_float = text_left_float + (CURSOR_COLUMN_INTEGER + 1) * column_width_float - column_width_float * 0.08
    text_mask_draw.rectangle((cursor_left_float, cursor_top_float, cursor_right_float, cursor_top_float + capital_height_integer), fill=255)
    return text_mask_image


def get_rounded_mask_image(size_pixel_integer, corner_radius_integer):
    rounded_mask_image = Image.new("L", (size_pixel_integer, size_pixel_integer), 0)
    ImageDraw.Draw(rounded_mask_image).rounded_rectangle((0, 0, size_pixel_integer - 1, size_pixel_integer - 1), radius=corner_radius_integer, fill=255)
    return rounded_mask_image


# ---- color encodings ----
def get_linear_light_array(srgb_value_array):
    srgb_fraction_array = srgb_value_array / 255
    return np.where(srgb_fraction_array <= .04045, srgb_fraction_array / 12.92, ((srgb_fraction_array + .055) / 1.055) ** 2.4)


def get_pq_encoded_array(nits_array):
    # The constants m1, m2, c1, c2 and c3 of SMPTE ST 2084, in that order.
    luminance_exponent_float, signal_exponent_float = .1593017578125, 78.84375
    numerator_offset_float, numerator_factor_float, denominator_factor_float = .8359375, 18.8515625, 18.6875
    luminance_fraction_array = np.clip(nits_array / 10000, 0, 1)
    return ((numerator_offset_float + numerator_factor_float * luminance_fraction_array**luminance_exponent_float)
            / (1 + denominator_factor_float * luminance_fraction_array**luminance_exponent_float)) ** signal_exponent_float


def get_composed_image(text_mask_image, shape_mask_image, is_hdr):
    text_coverage_array = np.asarray(text_mask_image, np.float64) / 255
    if is_hdr:   # blend in linear light, then PQ-encode
        background_nits_array = get_linear_light_array(np.float64(BACKGROUND_GRAY_INTEGER)) * SDR_WHITE_NITS_INTEGER
        gray_value_array = get_pq_encoded_array(background_nits_array + text_coverage_array * (GLOW_NITS_INTEGER - background_nits_array)) * 255
    else:
        gray_value_array = BACKGROUND_GRAY_INTEGER + text_coverage_array * (255 - BACKGROUND_GRAY_INTEGER)
    gray_image = Image.fromarray(np.round(gray_value_array).astype(np.uint8), "L")
    rgb_image = Image.merge("RGB", (gray_image, gray_image, gray_image))
    if shape_mask_image is None:
        return rgb_image
    rgba_image = rgb_image.convert("RGBA")
    rgba_image.putalpha(shape_mask_image)
    return rgba_image


def get_square_logo_image(shape_kind_string, size_pixel_integer, is_hdr=False):
    max_text_size_float = MASTER_SIZE_PIXEL_INTEGER * .66
    circle_radius_float = MASTER_SIZE_PIXEL_INTEGER * .40 if shape_kind_string == "circle" else None
    font_size_integer = get_fitting_font_size_integer(max_text_size_float, max_text_size_float, circle_radius_float)
    logo_size_tuple = (size_pixel_integer, size_pixel_integer)
    text_mask_image = get_text_mask_image(MASTER_SIZE_PIXEL_INTEGER, MASTER_SIZE_PIXEL_INTEGER, font_size_integer).resize(logo_size_tuple, Image.LANCZOS)
    shape_mask_image = None
    if shape_kind_string == "rounded":
        shape_mask_image = get_rounded_mask_image(MASTER_SIZE_PIXEL_INTEGER, int(MASTER_SIZE_PIXEL_INTEGER * .16)).resize(logo_size_tuple, Image.LANCZOS)
    return get_composed_image(text_mask_image, shape_mask_image, is_hdr)


def get_wide_logo_image(width_pixel_integer, height_pixel_integer, text_height_fraction_float, is_hdr=False):
    master_width_integer, master_height_integer = width_pixel_integer * 2, height_pixel_integer * 2
    font_size_integer = get_fitting_font_size_integer(master_width_integer * .8, master_height_integer * text_height_fraction_float)
    text_mask_image = get_text_mask_image(master_width_integer, master_height_integer, font_size_integer)
    return get_composed_image(text_mask_image.resize((width_pixel_integer, height_pixel_integer), Image.LANCZOS), None, is_hdr)


def save_png(logo_image, file_name_string, logo_dir_string=SDR_LOGO_DIR_STRING, **png_option_dict):
    logo_image.save(os.path.join(logo_dir_string, file_name_string), optimize=True, **png_option_dict)


def save_hdr_png_and_jpg(logo_image, file_stem_string):
    save_png(logo_image, file_stem_string + ".png", HDR_LOGO_DIR_STRING, icc_profile=HDR_ICC_PROFILE_BYTES)
    logo_image.convert("RGB").save(os.path.join(HDR_LOGO_DIR_STRING, file_stem_string + ".jpg"), quality=95, subsampling=0, icc_profile=HDR_ICC_PROFILE_BYTES)


# ---- SDR set ----
for logo_size_integer in [16, 32, 48, 64, 128, 256, 512, 1024]:
    save_png(get_square_logo_image("rounded", logo_size_integer), f"logo-rounded-{logo_size_integer}.png")
    save_png(get_square_logo_image("square", logo_size_integer), f"logo-square-{logo_size_integer}.png")
save_png(get_square_logo_image("rounded", 16), "favicon-16x16.png")
save_png(get_square_logo_image("rounded", 32), "favicon-32x32.png")
save_png(get_square_logo_image("square", 180), "apple-touch-icon.png")
save_png(get_square_logo_image("rounded", 192), "android-chrome-192x192.png")
save_png(get_square_logo_image("rounded", 512), "android-chrome-512x512.png")
save_png(get_square_logo_image("circle", 400), "social-profile-400.png")
save_png(get_square_logo_image("circle", 1024), "social-profile-1024.png")
get_square_logo_image("rounded", 256).save(os.path.join(SDR_LOGO_DIR_STRING, "favicon.ico"), sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])
WIDE_LOGO_TUPLE_LIST = [("og-image-1200x630", 1200, 630, .62), ("linkedin-banner-1584x396", 1584, 396, .8), ("x-header-1500x500", 1500, 500, .75)]
for wide_file_stem_string, wide_width_integer, wide_height_integer, wide_text_fraction_float in WIDE_LOGO_TUPLE_LIST:
    save_png(get_wide_logo_image(wide_width_integer, wide_height_integer, wide_text_fraction_float), wide_file_stem_string + ".png")

# ---- HDR set (social / web images) ----
save_hdr_png_and_jpg(get_square_logo_image("circle", 400, True), "social-profile-400-hdr")
save_hdr_png_and_jpg(get_square_logo_image("circle", 1024, True), "social-profile-1024-hdr")
save_hdr_png_and_jpg(get_square_logo_image("square", 1024, True), "logo-square-1024-hdr")
for wide_file_stem_string, wide_width_integer, wide_height_integer, wide_text_fraction_float in WIDE_LOGO_TUPLE_LIST:
    save_hdr_png_and_jpg(get_wide_logo_image(wide_width_integer, wide_height_integer, wide_text_fraction_float, True), wide_file_stem_string + "-hdr")
print("done")
